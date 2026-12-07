import type { LngLatBounds } from '@maplibre/maplibre-react-native'

// Pure helpers for offline areas: which tiles a download covers, roughly how
// big it is, and which part of the map the on-screen frame holds. No React,
// no native calls, so the numbers can be checked in plain Node.

export type DetailLevel = 'standard' | 'high'

// Map zooms an area is saved for. The low end gives context when the user
// zooms out to find their bearings; it costs only a handful of tiles.
export const OFFLINE_MIN_ZOOM = 10

// The top map zoom per detail level. The satellite tiles are 256 px, and
// MapLibre asks for a 256 px raster one zoom deeper than the map zoom
// (round(z + 1)), so 17 saves photo tiles down to z18 (~0.6 m per pixel at the
// equator) and 18 down to z19 (~0.3 m). Past the saved zoom the map keeps
// showing the deepest saved tile, just softer.
export const DETAIL_MAX_ZOOM: Record<DetailLevel, number> = {
  standard: 17,
  high: 18,
}

// Average bytes per tile, measured on Esri imagery and the Esri vector
// basemap across forest, farmland and city (2026-12). Remote forest often has
// no imagery past z17/z18 and answers with a ~200 byte placeholder, so real
// downloads there come in under the estimate.
const RASTER_TILE_BYTES = 18_000
const VECTOR_TILE_BYTES = 25_000

// Keeps one area to a size a phone can hold and a field team can download on
// a decent connection (about 360 MB at the average above).
export const MAX_RASTER_TILES = 20_000

// Above this the save screen suggests wifi.
export const LARGE_DOWNLOAD_BYTES = 100 * 1024 * 1024

const MAX_LAT = 85.051129

const clampLat = (lat: number) => Math.max(-MAX_LAT, Math.min(MAX_LAT, lat))

const lonToTileX = (lon: number, z: number) => {
  const n = 2 ** z
  return Math.min(n - 1, Math.max(0, Math.floor(((lon + 180) / 360) * n)))
}

const latToTileY = (lat: number, z: number) => {
  const n = 2 ** z
  const r = (clampLat(lat) * Math.PI) / 180
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)
  return Math.min(n - 1, Math.max(0, y))
}

const tilesAtZoom = ([west, south, east, north]: LngLatBounds, z: number): number => {
  const rows = latToTileY(south, z) - latToTileY(north, z) + 1
  if (west <= east) {
    return (lonToTileX(east, z) - lonToTileX(west, z) + 1) * rows
  }
  // Crosses the antimeridian: two strips.
  const n = 2 ** z
  return (n - lonToTileX(west, z) + lonToTileX(east, z) + 1) * rows
}

const sumTiles = (bounds: LngLatBounds, minZ: number, maxZ: number) => {
  let total = 0
  for (let z = minZ; z <= maxZ; z++) total += tilesAtZoom(bounds, z)
  return total
}

// Mirrors MapLibre's coveringZoomLevel for the two sources in an offline
// area, so the estimate counts the tiles the downloader will actually fetch.
export const rasterZoomRange = (minZoom: number, maxZoom: number, sourceMaxZoom = 24) =>
  [Math.round(minZoom + 1), Math.min(sourceMaxZoom, Math.round(maxZoom + 1))] as const

export const vectorZoomRange = (minZoom: number, maxZoom: number, sourceMaxZoom = 15) =>
  [Math.floor(minZoom), Math.min(sourceMaxZoom, Math.floor(maxZoom))] as const

export interface AreaEstimate {
  rasterTiles: number
  vectorTiles: number
  bytes: number
  areaKm2: number
  tooLarge: boolean
}

export const estimateArea = (bounds: LngLatBounds, detail: DetailLevel): AreaEstimate => {
  const maxZoom = DETAIL_MAX_ZOOM[detail]
  const [rMin, rMax] = rasterZoomRange(OFFLINE_MIN_ZOOM, maxZoom)
  const [vMin, vMax] = vectorZoomRange(OFFLINE_MIN_ZOOM, maxZoom)
  const rasterTiles = sumTiles(bounds, rMin, rMax)
  const vectorTiles = sumTiles(bounds, vMin, vMax)
  return {
    rasterTiles,
    vectorTiles,
    bytes: rasterTiles * RASTER_TILE_BYTES + vectorTiles * VECTOR_TILE_BYTES,
    areaKm2: areaOfBounds(bounds),
    tooLarge: rasterTiles > MAX_RASTER_TILES,
  }
}

const EARTH_RADIUS_KM = 6371.0088

export const areaOfBounds = ([west, south, east, north]: LngLatBounds): number => {
  const toRad = Math.PI / 180
  const width = west <= east ? east - west : 360 - west + east
  return (
    EARTH_RADIUS_KM ** 2 *
    Math.abs(Math.sin(clampLat(north) * toRad) - Math.sin(clampLat(south) * toRad)) *
    width * toRad
  )
}

// Web Mercator y, 0 at the top of the world and 1 at the bottom.
const mercY = (lat: number) => {
  const r = (clampLat(lat) * Math.PI) / 180
  return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2
}

const latFromMercY = (y: number) =>
  (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI

export interface FrameRect {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * The geographic bounds of a rectangle drawn over the map, from the map's own
 * visible bounds and size. Exact while the map is north-up and flat, which is
 * why the save screen turns rotation and pitch off.
 */
export const frameBounds = (
  visible: LngLatBounds,
  mapSize: { width: number; height: number },
  frame: FrameRect,
): LngLatBounds => {
  const [west, south, east, north] = visible
  const span = west <= east ? east - west : 360 - west + east
  const lonAt = (x: number) => {
    const lon = west + (x / mapSize.width) * span
    return lon > 180 ? lon - 360 : lon
  }
  const top = mercY(north)
  const bottom = mercY(south)
  const latAt = (y: number) => latFromMercY(top + (y / mapSize.height) * (bottom - top))
  return [lonAt(frame.left), latAt(frame.bottom), lonAt(frame.right), latAt(frame.top)]
}

export const isValidBounds = (b: unknown): b is LngLatBounds =>
  Array.isArray(b) &&
  b.length === 4 &&
  b.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
  b[1] < b[3]

export const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  const mb = bytes / (1024 * 1024)
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  if (mb < 10) return `${mb.toFixed(1)} MB`
  if (mb < 1024) return `${Math.round(mb)} MB`
  return `${(mb / 1024).toFixed(1)} GB`
}

// Hectares for anything under a square kilometre, since that is how the
// people planting talk about land.
export const formatArea = (km2: number): string => {
  if (!Number.isFinite(km2) || km2 <= 0) return '0 ha'
  if (km2 < 1) return `${Math.max(1, Math.round(km2 * 100))} ha`
  if (km2 < 10) return `${km2.toFixed(1)} km²`
  return `${Math.round(km2).toLocaleString()} km²`
}
