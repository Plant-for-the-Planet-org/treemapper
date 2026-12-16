import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@realm/react'
import { useSelector } from 'react-redux'
import turfArea from '@turf/area'
import booleanPointInPolygon from '@turf/boolean-point-in-polygon'
import store, { RootState } from 'src/store'
import { RealmSchema } from 'src/types/enum/db.enum'
import { cellAt, findCell, geometryAnchor, GridCellHit, parseSiteGrid, SiteWithGrid } from 'src/utils/helpers/siteGrid'
import useLocationPermission, { subscribeToLiveFixes } from 'src/hooks/useLocationPermission'
import { FIX_MAX_AGE_MS, LIVE_FIX_TIMEOUT_MS } from 'src/gps/constants'

// A gridded site plus its drawn outline, for "is the user really inside this
// site". Mobile only: the web copy of siteGrid.ts has no use for it.
export interface SiteGridWithOutline extends SiteWithGrid {
  // GeoJSON Polygon or MultiPolygon, or null when the stored one is unusable.
  outline: any | null
  // Square metres, 0 when unknown. Picks the smaller site when two overlap.
  area: number
}

const parseOutline = (raw: unknown): { outline: any | null; area: number } => {
  try {
    const g = typeof raw === 'string' ? JSON.parse(raw) : raw
    const geom = g?.type === 'Feature' ? g.geometry : g
    if (geom?.type !== 'Polygon' && geom?.type !== 'MultiPolygon') return { outline: null, area: 0 }
    return { outline: geom, area: turfArea(geom) }
  } catch {
    return { outline: null, area: 0 }
  }
}

// Every site grid that is on, across the projects stored on this device. Live:
// a project sync that turns a grid on or off re-renders the callers.
const useSiteGrids = (): SiteGridWithOutline[] => {
  const projects = useQuery(RealmSchema.Projects, data => data)
  return useMemo(() => {
    const out: SiteGridWithOutline[] = []
    const seen = new Set<string>()
    for (const project of projects) {
      for (const site of ((project as any).sites || [])) {
        if (!site?.grid || seen.has(site.id)) continue
        try {
          const grid = parseSiteGrid(JSON.parse(site.grid))
          if (grid?.enabled) {
            seen.add(site.id)
            out.push({ uid: site.id, name: site.name || '', grid, ...parseOutline(site.geometry) })
          }
        } catch {
          // A bad stored value only hides that one grid.
        }
      }
    }
    return out
  }, [projects])
}

export default useSiteGrids

export type UserGridCell = GridCellHit & { siteUid: string; siteName: string }

// Which grid cell the user stands in, when gridded sites may overlap.
//
// A site counts only when the point is inside its drawn outline, not just
// inside one of its cells: a cell is a full 100 m square, so on a small site it
// reaches well past the boundary, and the chip used to say "A1 Test" to someone
// already outside Test. When several sites qualify, the one picked in the site
// selector wins, then the smallest, since it is the more specific place.
export const pickUserCell = (
  sites: SiteGridWithOutline[],
  lon: number,
  lat: number,
  selectedSiteUid?: string | null,
): UserGridCell | null => {
  let best: { site: SiteGridWithOutline; hit: GridCellHit } | null = null
  for (const site of sites) {
    const hit = cellAt(site.grid, lon, lat)
    if (!hit?.inSite) continue
    if (site.outline) {
      try {
        if (!booleanPointInPolygon([lon, lat], site.outline)) continue
      } catch {
        // A bad outline falls back to the cell test alone.
      }
    }
    if (site.uid === selectedSiteUid) return { ...hit, siteUid: site.uid, siteName: site.name }
    // Unknown area (0) sorts last, so a site with a usable outline wins.
    const area = site.area || Number.MAX_SAFE_INTEGER
    const bestArea = best ? best.site.area || Number.MAX_SAFE_INTEGER : Infinity
    if (!best || area < bestArea) best = { site, hit }
  }
  return best ? { ...best.hit, siteUid: best.site.uid, siteName: best.site.name } : null
}

const sameCell = (a: UserGridCell | null, b: UserGridCell | null) =>
  a === b || (!!a && !!b && a.siteUid === b.siteUid && a.label === b.label)

// The grid cell under the user right now, or null.
//
// Reads every live reading from the shared GPS watch, not the store's fix. The
// store keeps the best recent fix and may hold an older, tighter one for up to
// 20 s while newer readings arrive, which is right for saving a point and wrong
// for "where am I walking". This hook holds the watch itself, so it does not
// depend on some other component on the screen keeping it alive.
//
// It re-renders only when the cell changes, not once a second, and goes back
// to null when no reading has come in for LIVE_FIX_TIMEOUT_MS, so a stale cell
// is never shown as if it were current.
export const useUserGridCell = (sites: SiteGridWithOutline[]): UserGridCell | null => {
  useLocationPermission({ track: true })
  const selectedSiteUid = useSelector((state: RootState) => state.projectState.projectSite.siteId)
  const [cell, setCell] = useState<UserGridCell | null>(null)
  const last = useRef<{ lon: number; lat: number; at: number } | null>(null)

  // Recompute from a reading and publish only a real change.
  const apply = useRef((lon: number, lat: number) => {})
  apply.current = (lon: number, lat: number) => {
    const next = sites.length ? pickUserCell(sites, lon, lat, selectedSiteUid) : null
    setCell(prev => (sameCell(prev, next) ? prev : next))
  }

  // Seed from the store so the chip does not wait for the first live reading,
  // but only when that fix is recent.
  useEffect(() => {
    if (last.current) return
    const { user_location, last_fix_at } = store.getState().gpsState
    if (!user_location || user_location[0] === 0 || !last_fix_at) return
    // Seeded readings count as live for one timeout window only.
    if (Date.now() - last_fix_at > Math.min(FIX_MAX_AGE_MS, LIVE_FIX_TIMEOUT_MS)) return
    last.current = { lon: user_location[0], lat: user_location[1], at: last_fix_at }
  }, [])

  useEffect(() => subscribeToLiveFixes(fix => {
    last.current = { lon: fix.coords[0], lat: fix.coords[1], at: Date.now() }
    apply.current(fix.coords[0], fix.coords[1])
  }), [])

  // A change of sites (a grid turned on or off) or of the selected site must
  // move the chip at once, not on the next reading.
  useEffect(() => {
    const fresh = last.current && Date.now() - last.current.at <= LIVE_FIX_TIMEOUT_MS
    if (fresh) apply.current(last.current!.lon, last.current!.lat)
    else setCell(null)
  }, [sites, selectedSiteUid])

  // Drop the cell once readings stop.
  useEffect(() => {
    const timer = setInterval(() => {
      if (last.current && Date.now() - last.current.at > LIVE_FIX_TIMEOUT_MS) {
        setCell(prev => (prev ? null : prev))
      }
    }, 2000)
    return () => clearInterval(timer)
  }, [])

  return cell
}

// Grid cell name for a stored intervention (location.coordinates is a JSON
// string in Realm), or null when it is not inside any gridded site.
export const interventionGridCell = (
  sites: SiteWithGrid[],
  location: { type?: string; coordinates?: string } | undefined,
  siteId?: string,
): string | null => {
  if (!sites.length || !location?.coordinates) return null
  try {
    const anchor = geometryAnchor({ type: location.type, coordinates: JSON.parse(location.coordinates) })
    if (!anchor) return null
    const hit = findCell(sites, anchor[0], anchor[1], siteId || null)
    return hit?.inSite ? hit.label : null
  } catch {
    return null
  }
}
