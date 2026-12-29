// Site grid, client half. The server builds the grid once and stores it in
// `site.metadata.grid` (apps/server/src/sites/site-grid.ts explains why). This
// file only reads that config: it draws it, finds the cell under a point, and
// looks a cell up by its label. It does no geometry of its own, so web and
// mobile always agree on what "D4" means.
//
// This is a copy of apps/web/src/lib/siteGrid.ts (mobile shares no code with
// web). Keep them in step. The server side is apps/server/src/sites/site-grid.ts.

export interface SiteGridConfig {
  version: number
  enabled: boolean
  cellSize: number
  origin: [number, number]
  step: [number, number]
  cols: number
  rows: number
  mask: number[][]
  builtAt: string
}

export interface GridCellHit {
  label: string
  col: number
  row: number
  // False when the point is inside the grid's rectangle but in a cell that does
  // not touch the site (a corner of the bounding box).
  inSite: boolean
}

// The server builds no grid above this many cells, so a larger one is not ours.
// Every cell is drawn as a shape: too many, or ranges that leave the grid or
// overlap, would freeze the map.
const SITE_GRID_MAX_CELLS = 20000

// One row of the mask: inclusive ranges inside the grid, west to east, no overlap.
function isRowMask(ranges: unknown, cols: number): boolean {
  if (!Array.isArray(ranges) || ranges.length % 2 !== 0) return false
  let last = -1
  for (let i = 0; i < ranges.length; i += 2) {
    const [start, end] = [ranges[i], ranges[i + 1]]
    if (!Number.isInteger(start) || !Number.isInteger(end) || start <= last || end < start || end >= cols) return false
    last = end
  }
  return true
}

export function parseSiteGrid(value: unknown): SiteGridConfig | null {
  const g = value as SiteGridConfig
  if (!g || typeof g !== 'object') return null
  if (!Array.isArray(g.origin) || !Array.isArray(g.step) || !Array.isArray(g.mask)) return null
  if (!Number.isInteger(g.cols) || !Number.isInteger(g.rows) || g.cols < 1 || g.rows < 1) return null
  if (g.cols * g.rows > SITE_GRID_MAX_CELLS) return null
  if (!(g.step[0] > 0) || !(g.step[1] > 0)) return null
  if (g.mask.length > g.rows || !g.mask.every((ranges) => isRowMask(ranges, g.cols))) return null
  return g
}

// 0 -> A, 25 -> Z, 26 -> AA (bijective base 26).
export function columnLabel(col: number): string {
  let n = col + 1
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

export function cellLabel(col: number, row: number): string {
  return `${columnLabel(col)}${row + 1}`
}

function isMasked(grid: SiteGridConfig, col: number, row: number): boolean {
  const ranges = grid.mask[row] || []
  for (let i = 0; i + 1 < ranges.length; i += 2) {
    if (col >= ranges[i] && col <= ranges[i + 1]) return true
  }
  return false
}

function forEachCell(grid: SiteGridConfig, fn: (col: number, row: number) => void) {
  for (let row = 0; row < grid.rows; row++) {
    const ranges = grid.mask[row] || []
    for (let i = 0; i + 1 < ranges.length; i += 2) {
      for (let col = ranges[i]; col <= ranges[i + 1]; col++) fn(col, row)
    }
  }
}

export function cellBounds(grid: SiteGridConfig, col: number, row: number): [number, number, number, number] {
  const [ox, oy] = grid.origin
  const [dx, dy] = grid.step
  return [ox + col * dx, oy + row * dy, ox + (col + 1) * dx, oy + (row + 1) * dy]
}

// The cell under a point, or null when it is outside the grid's rectangle.
export function cellAt(grid: SiteGridConfig, lon: number, lat: number): GridCellHit | null {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null
  const col = Math.floor((lon - grid.origin[0]) / grid.step[0])
  const row = Math.floor((lat - grid.origin[1]) / grid.step[1])
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return null
  return { label: cellLabel(col, row), col, row, inSite: isMasked(grid, col, row) }
}

// "d4", " D4 " and "D 4" all resolve. Returns null for a label outside the grid.
export function parseCellLabel(grid: SiteGridConfig, label: string): { col: number; row: number } | null {
  const m = /^\s*([A-Za-z]+)\s*(\d+)\s*$/.exec(label || '')
  if (!m) return null
  let col = 0
  for (const ch of m[1].toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64)
  col -= 1
  const row = parseInt(m[2], 10) - 1
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return null
  return { col, row }
}

// GeoJSON for drawing: one closed polygon per cell that touches the site, and
// one point per cell carrying its label.
export function gridToGeoJSON(grid: SiteGridConfig, siteUid: string) {
  const cells: any[] = []
  const labels: any[] = []
  forEachCell(grid, (col, row) => {
    const [x0, y0, x1, y1] = cellBounds(grid, col, row)
    const label = cellLabel(col, row)
    cells.push({
      type: 'Feature',
      properties: { siteUid, label },
      geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] },
    })
    labels.push({
      type: 'Feature',
      properties: { siteUid, label },
      geometry: { type: 'Point', coordinates: [(x0 + x1) / 2, (y0 + y1) / 2] },
    })
  })
  return {
    cells: { type: 'FeatureCollection', features: cells },
    labels: { type: 'FeatureCollection', features: labels },
  }
}

export interface SiteWithGrid {
  uid: string
  name: string
  grid: SiteGridConfig
}

// Pick out the sites whose grid is on, from any list of sites that carry
// `metadata`.
export function sitesWithGrid(sites: Array<{ uid?: string; id?: any; name?: string; metadata?: any }>): SiteWithGrid[] {
  const out: SiteWithGrid[] = []
  for (const s of sites || []) {
    const grid = parseSiteGrid(s?.metadata?.grid)
    if (grid?.enabled && s.uid) out.push({ uid: s.uid, name: s.name || '', grid })
  }
  return out
}

// The cell for a point across several sites. Prefer the given site, then any
// site whose drawn cells contain the point, then a bare rectangle hit.
export function findCell(
  sites: SiteWithGrid[],
  lon: number,
  lat: number,
  preferSiteUid?: string | null,
): (GridCellHit & { siteUid: string; siteName: string }) | null {
  if (!sites.length) return null
  if (preferSiteUid) {
    const s = sites.find((x) => x.uid === preferSiteUid)
    const hit = s && cellAt(s.grid, lon, lat)
    if (s && hit) return { ...hit, siteUid: s.uid, siteName: s.name }
  }
  let loose: (GridCellHit & { siteUid: string; siteName: string }) | null = null
  for (const s of sites) {
    const hit = cellAt(s.grid, lon, lat)
    if (!hit) continue
    if (hit.inSite) return { ...hit, siteUid: s.uid, siteName: s.name }
    loose ??= { ...hit, siteUid: s.uid, siteName: s.name }
  }
  return loose
}

// A representative point for any GeoJSON geometry: the point itself, or the
// middle of its bounding box. Good enough to name a cell for a record.
export function geometryAnchor(geometry: any): [number, number] | null {
  if (!geometry) return null
  if (typeof geometry === 'string') {
    try { geometry = JSON.parse(geometry) } catch { return null }
  }
  if (geometry.type === 'Feature') return geometryAnchor(geometry.geometry)
  if (geometry.type === 'FeatureCollection') {
    const geoms = (geometry.features || []).map((f: any) => f?.geometry).filter(Boolean)
    if (geoms.length === 1) return geometryAnchor(geoms[0])
    return geometryAnchor({ type: 'GeometryCollection', geometries: geoms })
  }
  if (geometry.type === 'Point') {
    const [x, y] = geometry.coordinates || []
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  const walk = (c: any) => {
    if (typeof c?.[0] === 'number') {
      minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0])
      minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1])
    } else if (Array.isArray(c)) c.forEach(walk)
  }
  if (geometry.type === 'GeometryCollection') (geometry.geometries || []).forEach((g: any) => walk(g.coordinates))
  else walk(geometry.coordinates)
  return Number.isFinite(minX) ? [(minX + maxX) / 2, (minY + maxY) / 2] : null
}
