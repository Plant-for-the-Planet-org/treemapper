import { useMemo } from 'react'
import { useQuery } from '@realm/react'
import { RealmSchema } from 'src/types/enum/db.enum'
import { findCell, geometryAnchor, parseSiteGrid, SiteWithGrid } from 'src/utils/helpers/siteGrid'

// Every site grid that is on, across the projects stored on this device. Live:
// a project sync that turns a grid on or off re-renders the callers.
const useSiteGrids = (): SiteWithGrid[] => {
  const projects = useQuery(RealmSchema.Projects, data => data)
  return useMemo(() => {
    const out: SiteWithGrid[] = []
    const seen = new Set<string>()
    for (const project of projects) {
      for (const site of ((project as any).sites || [])) {
        if (!site?.grid || seen.has(site.id)) continue
        try {
          const grid = parseSiteGrid(JSON.parse(site.grid))
          if (grid?.enabled) {
            seen.add(site.id)
            out.push({ uid: site.id, name: site.name || '', grid })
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

// The grid cell under the user's latest GPS fix, or null. Recomputed on every
// fix (about once a second), which is a few divisions per gridded site.
export const useCurrentGridCell = (sites: SiteWithGrid[], location: number[] | undefined) =>
  useMemo(() => {
    if (!sites.length || !location || location.length < 2 || location[0] === 0) return null
    return findCell(sites, location[0], location[1])
  }, [sites, location?.[0], location?.[1]])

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
