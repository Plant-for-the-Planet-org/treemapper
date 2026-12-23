'use client'

import { useEffect, useMemo, useState } from 'react'
import { Layer, Marker, Source, useMap } from 'react-map-gl/maplibre'
import { cellBounds, cellLabel, columnLabel, gridToGeoJSON, type SiteWithGrid } from '@/lib/siteGrid'

// Amber reads on the light, dark and satellite styles, and stays apart from the
// green the app uses for sites and interventions.
export const GRID_COLOR = '#f59e0b'

// Text is drawn as HTML markers, like every other label on these maps (no
// basemap style here carries glyphs). So only what is on screen is drawn, and
// never more than this many at once.
const MAX_LABELS = 400
// A 100 m cell is ~40 px wide at zoom 16 near the equator.
const CELL_LABEL_ZOOM = 16
const AXIS_LABEL_ZOOM = 13

interface Props {
  sites: SiteWithGrid[]
  // Optional cell to highlight, e.g. after a "go to cell" search.
  highlight?: { siteUid: string; label: string } | null
  // Prefix for source and layer ids, so two maps on one page never clash.
  idPrefix?: string
}

interface View { zoom: number; w: number; s: number; e: number; n: number }

const labelClass =
  'pointer-events-none select-none rounded-[3px] px-1 text-[11px] font-semibold leading-4 tabular-nums text-amber-900 bg-white/80 shadow-sm'

export default function SiteGridLayer({ sites, highlight, idPrefix = 'site-grid' }: Props) {
  const { current: map } = useMap()
  const [view, setView] = useState<View | null>(null)

  useEffect(() => {
    if (!map) return
    const read = () => {
      const b = map.getBounds()
      setView({ zoom: map.getZoom(), w: b.getWest(), s: b.getSouth(), e: b.getEast(), n: b.getNorth() })
    }
    read()
    map.on('moveend', read)
    return () => { map.off('moveend', read) }
  }, [map])

  const cells = useMemo(() => {
    const features: any[] = []
    for (const s of sites) features.push(...gridToGeoJSON(s.grid, s.uid).cells.features)
    return { type: 'FeatureCollection', features } as any
  }, [sites])

  const labels = useMemo(() => {
    if (!view || view.zoom < AXIS_LABEL_ZOOM) return []
    const out: { key: string; lon: number; lat: number; text: string }[] = []
    const inView = (lon: number, lat: number) => lon >= view.w && lon <= view.e && lat >= view.s && lat <= view.n

    for (const s of sites) {
      const g = s.grid
      const [ox, oy] = g.origin
      const [dx, dy] = g.step
      const gridW = ox, gridE = ox + g.cols * dx, gridS = oy, gridN = oy + g.rows * dy
      if (gridE < view.w || gridW > view.e || gridN < view.s || gridS > view.n) continue

      if (view.zoom >= CELL_LABEL_ZOOM) {
        // One label per visible cell that touches the site.
        const c0 = Math.max(0, Math.floor((view.w - ox) / dx))
        const c1 = Math.min(g.cols - 1, Math.floor((view.e - ox) / dx))
        const r0 = Math.max(0, Math.floor((view.s - oy) / dy))
        const r1 = Math.min(g.rows - 1, Math.floor((view.n - oy) / dy))
        for (let row = r0; row <= r1 && out.length < MAX_LABELS; row++) {
          const ranges = g.mask[row] || []
          for (let i = 0; i + 1 < ranges.length; i += 2) {
            for (let col = Math.max(c0, ranges[i]); col <= Math.min(c1, ranges[i + 1]); col++) {
              const [x0, y0, x1, y1] = cellBounds(g, col, row)
              out.push({ key: `${s.uid}:${col}:${row}`, lon: (x0 + x1) / 2, lat: (y0 + y1) / 2, text: cellLabel(col, row) })
            }
          }
        }
      } else {
        // Column letters along the top and row numbers down the left, as on a
        // paper map. Pulled inside the screen edge when the grid edge is off it.
        const padLat = (view.n - view.s) * 0.03
        const padLon = (view.e - view.w) * 0.02
        const topLat = Math.min(gridN, view.n - padLat)
        const leftLon = Math.max(gridW, view.w + padLon)
        if (topLat > gridS) {
          for (let col = 0; col < g.cols && out.length < MAX_LABELS; col++) {
            const lon = ox + (col + 0.5) * dx
            if (inView(lon, topLat)) out.push({ key: `${s.uid}:c${col}`, lon, lat: topLat, text: columnLabel(col) })
          }
        }
        if (leftLon < gridE) {
          for (let row = 0; row < g.rows && out.length < MAX_LABELS; row++) {
            const lat = oy + (row + 0.5) * dy
            if (inView(leftLon, lat)) out.push({ key: `${s.uid}:r${row}`, lon: leftLon, lat, text: String(row + 1) })
          }
        }
      }
    }
    return out
  }, [sites, view])

  if (!sites.length) return null

  const hlFilter: any = highlight
    ? ['all', ['==', ['get', 'siteUid'], highlight.siteUid], ['==', ['get', 'label'], highlight.label]]
    : ['==', ['get', 'label'], '']

  return (
    <>
      <Source id={`${idPrefix}-cells`} type="geojson" data={cells}>
        <Layer
          id={`${idPrefix}-highlight`}
          type="fill"
          filter={hlFilter}
          paint={{ 'fill-color': GRID_COLOR, 'fill-opacity': 0.35 }}
        />
        <Layer
          id={`${idPrefix}-lines`}
          type="line"
          minzoom={12}
          paint={{
            'line-color': GRID_COLOR,
            'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 16, 1.25, 19, 2],
            'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.3, 14, 0.85],
          }}
        />
      </Source>
      {labels.map((l) => (
        <Marker key={l.key} longitude={l.lon} latitude={l.lat} anchor="center">
          <span className={labelClass}>{l.text}</span>
        </Marker>
      ))}
    </>
  )
}
