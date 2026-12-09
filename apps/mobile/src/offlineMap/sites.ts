import bbox from '@turf/bbox'
import booleanPointInPolygon from '@turf/boolean-point-in-polygon'
import type { LngLatBounds } from '@maplibre/maplibre-react-native'
import { isValidBounds } from './tiles'

// Project sites as the save screen needs them: a name, a box to frame and a
// shape to draw. Site geometry is stored as a JSON string and has arrived as a
// bare geometry, a Feature or a FeatureCollection over time.

export interface SiteShape {
  id: string
  name: string
  bounds: LngLatBounds
  feature: GeoJSON.Feature
}

const toFeature = (raw: unknown): GeoJSON.Feature | null => {
  let g: any = raw
  if (typeof g === 'string') {
    try {
      g = JSON.parse(g)
    } catch {
      return null
    }
  }
  if (!g || typeof g !== 'object') return null
  if (g.type === 'Feature') return g.geometry ? g : null
  if (g.type === 'FeatureCollection') {
    const geometries = (g.features || []).map((f: any) => f?.geometry).filter(Boolean)
    if (geometries.length === 0) return null
    if (geometries.length === 1) return { type: 'Feature', properties: {}, geometry: geometries[0] }
    return { type: 'Feature', properties: {}, geometry: { type: 'GeometryCollection', geometries } }
  }
  if (typeof g.type === 'string' && (g.coordinates || g.geometries)) {
    return { type: 'Feature', properties: {}, geometry: g }
  }
  return null
}

export const siteShapes = (
  sites: ReadonlyArray<{ id: string; name: string; geometry: string }> | undefined | null,
): SiteShape[] => {
  if (!sites) return []
  const out: SiteShape[] = []
  for (const site of sites) {
    const feature = toFeature(site.geometry)
    if (!feature) continue
    let bounds: number[]
    try {
      bounds = bbox(feature as any)
    } catch {
      continue
    }
    if (!isValidBounds(bounds)) continue
    // A point site has no area to frame; give it about 300 m around.
    if (bounds[0] === bounds[2] || bounds[1] === bounds[3]) {
      const pad = 0.0015
      bounds = [bounds[0] - pad, bounds[1] - pad, bounds[2] + pad, bounds[3] + pad]
    }
    out.push({
      id: site.id,
      name: site.name,
      bounds: bounds as LngLatBounds,
      feature: { ...feature, properties: { id: site.id, name: site.name } },
    })
  }
  return out
}

/** The site whose shape holds the point, if any. */
export const siteAt = (shapes: SiteShape[], point: [number, number]): SiteShape | undefined =>
  shapes.find((s) => {
    const type = s.feature.geometry.type
    if (type !== 'Polygon' && type !== 'MultiPolygon') return false
    try {
      return booleanPointInPolygon(point, s.feature as any)
    } catch {
      return false
    }
  })
