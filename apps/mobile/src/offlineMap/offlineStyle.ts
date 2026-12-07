import NetInfo from '@react-native-community/netinfo'
import SatelliteLayer from 'assets/mapStyle/satelliteView'

// eslint-disable-next-line @typescript-eslint/no-var-requires
const BaseMapStyle = require('assets/mapStyle/mapStyleOutput.json')

// Where an offline area is downloaded from.
//
// MapLibre downloads an area from a style URL, and on Android it can only
// fetch http(s): a style file written to the phone is dropped without an
// error and the download never starts. So the server builds the style
// (apps/server/src/offline-map-style) from the templates sent here.
//
// Everything sent is read from the two live map styles, never typed out a
// second time. Offline tiles are stored under their URL template, tile size
// and scheme, and the live map only finds them with no signal when it asks
// with exactly the same ones. One area holds both: the satellite photos, and
// the vector basemap with its label fonts, which the "Map" view draws and the
// water check (utils/map/waterCheck.ts) reads in both views.

const imagery = SatelliteLayer.sources.imagery
const esri = BaseMapStyle.sources.esri

// Every font stack the vector style draws labels with. Without its glyphs a
// vector tile cannot finish laying out, so the Map view would stay blank
// offline even with the tiles on the phone.
const fontStacks = (): string[] => {
  const seen = new Set<string>()
  for (const layer of BaseMapStyle.layers as Array<{ layout?: Record<string, unknown> }>) {
    const font = layer.layout?.['text-font']
    if (Array.isArray(font) && font.every((f) => typeof f === 'string')) {
      seen.add(font.join(','))
    }
  }
  return [...seen]
}

export const offlineStyleParts = () => ({
  raster: imagery.tiles[0] as string,
  rasterTileSize: String(imagery.tileSize),
  rasterMaxZoom: String(imagery.maxzoom),
  vector: esri.tiles[0] as string,
  vectorMaxZoom: String(esri.maxzoom),
  glyphs: BaseMapStyle.glyphs as string,
  fonts: fontStacks().join('|'),
})

const apiBase = () => (process.env.EXPO_PUBLIC_API_ENDPOINT_MOBILE ?? '').replace(/\/+$/, '')

// Every value is encoded: iOS turns a URL with a raw "{", "|" or space into
// nil and silently falls back to a default style.
export const offlineStyleUrl = (): string => {
  const query = Object.entries(offlineStyleParts())
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&')
  return `${apiBase()}/external/offline-map-style?${query}`
}

export type StyleCheck = 'ok' | 'offline' | 'unavailable'

/**
 * Fetches the style once before a download starts. A download whose style
 * cannot load never fails: it waits forever at 0%. Checking first turns that
 * into a clear message (no signal, or a server without the endpoint yet).
 */
export const checkOfflineStyle = async (url: string): Promise<StyleCheck> => {
  const net = await NetInfo.fetch()
  if (net.isConnected === false || net.isInternetReachable === false) return 'offline'

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15_000)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) return 'unavailable'
    const style = await res.json()
    const parts = offlineStyleParts()
    const same =
      style?.version === 8 &&
      style.sources?.imagery?.tiles?.[0] === parts.raster &&
      style.sources?.basemap?.tiles?.[0] === parts.vector
    return same ? 'ok' : 'unavailable'
  } catch {
    const again = await NetInfo.fetch()
    return again.isConnected === false ? 'offline' : 'unavailable'
  } finally {
    clearTimeout(timer)
  }
}
