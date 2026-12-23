import React, { useMemo } from 'react'
import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native'
import { gridToGeoJSON, SiteWithGrid } from 'src/utils/helpers/siteGrid'

// Amber, as on the web dashboard, so the grid reads the same on both.
export const GRID_COLOR = '#f59e0b'

interface Props {
  sites: SiteWithGrid[]
  // The cell the user is standing in, filled softly.
  current?: { siteUid: string; label: string } | null
}

// The site grid: cell outlines, and a label in each cell once it is big
// enough on screen (a 100 m cell is ~40 pt wide at zoom 16). Labels use the
// basemap's own font, so an offline map pack that has the basemap labels has
// these too.
const SiteGridSource = ({ sites, current }: Props) => {
  const data = useMemo(() => {
    const cells: any[] = []
    const labels: any[] = []
    for (const s of sites) {
      const g = gridToGeoJSON(s.grid, s.uid)
      cells.push(...g.cells.features)
      labels.push(...g.labels.features)
    }
    // Text, not objects: the source turns an object into text again on every
    // render, and this one re-renders with each GPS reading. A big grid has
    // thousands of cells.
    return {
      cells: JSON.stringify({ type: 'FeatureCollection', features: cells }),
      labels: JSON.stringify({ type: 'FeatureCollection', features: labels }),
    }
  }, [sites])

  if (!sites.length) return null

  const currentFilter: any = current
    ? ['all', ['==', ['get', 'siteUid'], current.siteUid], ['==', ['get', 'label'], current.label]]
    : ['==', ['get', 'label'], '']

  return (
    <>
      <GeoJSONSource id="siteGridCells" data={data.cells}>
        <Layer
          id="siteGridCurrent"
          type="fill"
          filter={currentFilter}
          paint={{ 'fill-color': GRID_COLOR, 'fill-opacity': 0.25 }}
        />
        <Layer
          id="siteGridLines"
          type="line"
          minzoom={12}
          paint={{
            'line-color': GRID_COLOR,
            'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 16, 1.25, 19, 2],
            'line-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.3, 14, 0.9],
          }}
        />
      </GeoJSONSource>
      <GeoJSONSource id="siteGridLabels" data={data.labels}>
        <Layer
          id="siteGridLabelText"
          type="symbol"
          minzoom={15.5}
          layout={{
            'text-field': ['get', 'label'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 15.5, 10, 18, 14],
            'text-font': ['Ubuntu Regular'],
            'text-allow-overlap': false,
          }}
          paint={{
            'text-color': '#92400e',
            'text-halo-color': '#ffffff',
            'text-halo-width': 1.5,
          }}
        />
      </GeoJSONSource>
    </>
  )
}

export default SiteGridSource
