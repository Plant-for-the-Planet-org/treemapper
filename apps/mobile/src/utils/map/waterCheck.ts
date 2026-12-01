import { MapRef } from '@maplibre/maplibre-react-native'
import { File, Paths } from 'expo-file-system'

// Warns when a point is marked in a water body, by asking the map itself.
//
// There is no water dataset in the app. The Esri vector basemap already
// carries the shapes, so this queries what the map has drawn at the pin. Two
// facts about that basemap shape the whole check:
//
// - The sea is not a shape. It is the style's background colour, with the
//   "Land" polygon drawn over it. So "no land under the pin" means sea.
// - Lakes and wide rivers are polygons drawn on top of land, split into zoom
//   bands, so every band's layer id is listed below.
//
// Only permanent open water is listed on purpose. Swamp, marsh, intermittent
// lakes, inundated areas and playas are left out, because wetland restoration
// plants there, and stream *lines* are left out because riparian planting
// sits right next to them. This is a warning the user can override, never a
// block: mangroves are planted in tidal water.
//
// Offline it works wherever the vector tiles are on the device: the ambient
// cache, or an offline area (OfflineMapDisplay downloads a vector pack next to
// the satellite one for exactly this). Where no tiles exist the check answers
// 'unknown' and stays silent rather than guessing.

// eslint-disable-next-line @typescript-eslint/no-var-requires
const BaseMapStyle = require('assets/mapStyle/mapStyleOutput.json')

export const LAND_LAYER_ID = 'Land'

export const WATER_LAYER_IDS = [
  'Water area small scale',
  'Water area medium scale/Lake or river',
  'Water area large scale/Lake or river',
  'Water area/Lake, river or bay',
]

const CHECK_LAYER_IDS = [LAND_LAYER_ID, ...WATER_LAYER_IDS]

export type WaterCheckResult = 'water' | 'land' | 'unknown'

const baseLayer = (id: string) => {
  const layer = BaseMapStyle.layers.find((l: { id: string }) => l.id === id)
  if (!layer) {
    // The style JSON was replaced and a layer renamed. Fail loudly in dev;
    // in a release the check just loses that band.
    if (__DEV__) console.warn(`[waterCheck] layer "${id}" missing from map style`)
    return null
  }
  return layer
}

export const ESRI_VECTOR_SOURCE = BaseMapStyle.sources.esri

// The same layers, drawn at 1% opacity so the satellite view looks unchanged
// but still has something to query. Not 0: a layer with zero opacity is not
// rendered at all, and an unrendered layer may not be queryable.
export const hiddenWaterCheckLayers = () =>
  CHECK_LAYER_IDS.map(baseLayer)
    .filter(Boolean)
    .map((layer) => ({
      ...layer,
      paint: { 'fill-color': '#000000', 'fill-opacity': 0.01 },
    }))

export const checkPointForWater = async (
  map: MapRef | null,
  lngLat: [number, number],
): Promise<WaterCheckResult> => {
  if (!map) return 'unknown'
  try {
    // A pin placed during a camera move can be off screen, and nothing is
    // rendered there to query. The caller re-checks once the map settles.
    const [west, south, east, north] = await map.getBounds()
    const [lng, lat] = lngLat
    const onScreen = lat >= south && lat <= north &&
      (west <= east ? lng >= west && lng <= east : lng >= west || lng <= east)
    if (!onScreen) return 'unknown'

    const point = await map.project(lngLat)
    // Two queries, not one: a queried feature comes back as plain GeoJSON
    // with no layer id, so the layer filter is the only way to tell which
    // kind it was.
    const water = await map.queryRenderedFeatures(point, { layers: WATER_LAYER_IDS })
    if (water.length > 0) return 'water'
    const land = await map.queryRenderedFeatures(point, { layers: [LAND_LAYER_ID] })
    if (land.length > 0) return 'land'

    // Nothing at the pin is either open sea or simply no tiles (offline with
    // nothing cached). Tell them apart by whether anything at all is drawn on
    // screen: real sea next to a coast still has land in view.
    const inView = await map.queryRenderedFeatures({ layers: CHECK_LAYER_IDS })
    return inView.length > 0 ? 'water' : 'unknown'
  } catch (err) {
    if (__DEV__) console.warn('[waterCheck] query failed', err)
    return 'unknown'
  }
}

// Offline packs take a style *URL*, not a style object, on both platforms, so
// the vector pack points at a small style file written to the device. Its
// tiles use the same absolute URLs as the live map style, and the offline
// database is keyed by tile URL, so the live map reads what the pack saved.
export const VECTOR_PACK_MIN_ZOOM = 10
export const VECTOR_PACK_MAX_ZOOM = 15 // the Esri source's own maxzoom; higher zooms overscale

export const waterCheckStyleUrl = (): string => {
  const style = {
    version: 8,
    name: 'water-check',
    sources: { esri: ESRI_VECTOR_SOURCE },
    layers: CHECK_LAYER_IDS.map(baseLayer).filter(Boolean),
  }
  const file = new File(Paths.document, 'water-check-style.json')
  file.write(JSON.stringify(style))
  return file.uri
}
