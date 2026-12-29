// Site grid: a fixed, north-up grid of square cells laid over one site, so a
// team can say "work in D4" and everyone means the same patch of ground.
//
// The server computes the grid ONCE, when an admin turns it on, and stores the
// result in `site.metadata.grid`. Web and mobile only read it. That is the
// whole point: if each client worked the grid out for itself from the outline,
// two devices could disagree by one cell and "D4" would stop being a shared
// name. So the stored config carries everything a client needs, including the
// step in degrees, and no client does any trigonometry.
//
// Labels: columns are letters, west to east (A..Z, AA, AB, ...). Rows are
// numbers, south to north, starting at 1. A cell reads "D4".
//
// The same pure helpers are copied in apps/web/src/lib/siteGrid.ts and
// apps/mobile/src/utils/helpers/siteGrid.ts. Mobile cannot import from here.
// Keep the three in step.

export const SITE_GRID_VERSION = 1;

// Default cell edge in metres. 100 m x 100 m = 1 ha.
export const SITE_GRID_DEFAULT_CELL_SIZE = 100;

// Above this many cells in the bounding box the grid is refused. 20,000 cells
// at 1 ha is a 200 km2 bounding box, far past what a ranger team refers to by
// cell name, and it keeps the stored mask and the client layers small.
export const SITE_GRID_MAX_CELLS = 20000;

// Metres per degree of latitude (and of longitude at the equator), the usual
// spherical figure. Error over a few km is far below GPS noise.
const METRES_PER_DEGREE = 111320;

export interface SiteGridConfig {
  version: number;
  enabled: boolean;
  // Cell edge in metres.
  cellSize: number;
  // South-west corner of the grid, [lon, lat].
  origin: [number, number];
  // Cell size in degrees, [dLon, dLat]. Stored so every client uses the exact
  // same numbers.
  step: [number, number];
  cols: number;
  rows: number;
  // Which cells touch the site. One entry per row (index 0 = row 1, the
  // southern row), each a flat list of inclusive column ranges:
  // [start, end, start, end, ...]. An empty list means no cell in that row.
  mask: number[][];
  builtAt: string;
}

export function gridStep(cellSize: number, originLat: number): [number, number] {
  const dLat = cellSize / METRES_PER_DEGREE;
  const dLon = cellSize / (METRES_PER_DEGREE * Math.cos((originLat * Math.PI) / 180));
  return [dLon, dLat];
}

// 0 -> A, 25 -> Z, 26 -> AA, 27 -> AB, ... (bijective base 26).
export function columnLabel(col: number): string {
  let n = col + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function cellLabel(col: number, row: number): string {
  return `${columnLabel(col)}${row + 1}`;
}

// Turn the (row, col) pairs PostGIS returns into the compact per-row ranges.
export function buildMask(rows: number, cells: Array<{ r: number; c: number }>): number[][] {
  const byRow: number[][] = Array.from({ length: rows }, () => []);
  for (const { r, c } of cells) {
    if (r >= 0 && r < rows) byRow[r].push(c);
  }
  return byRow.map((cols) => {
    cols.sort((a, b) => a - b);
    const ranges: number[] = [];
    for (const c of cols) {
      const last = ranges.length - 1;
      if (last >= 1 && ranges[last] === c - 1) {
        ranges[last] = c;
      } else {
        ranges.push(c, c);
      }
    }
    return ranges;
  });
}

// One row of the mask: inclusive ranges inside the grid, west to east, no overlap.
function isRowMask(ranges: unknown, cols: number): boolean {
  if (!Array.isArray(ranges) || ranges.length % 2 !== 0) return false;
  let last = -1;
  for (let i = 0; i < ranges.length; i += 2) {
    const [start, end] = [ranges[i], ranges[i + 1]];
    if (!Number.isInteger(start) || !Number.isInteger(end) || start <= last || end < start || end >= cols) return false;
    last = end;
  }
  return true;
}

/** Site metadata from a client, without a grid: only `PUT .../grid` makes one. */
export function withoutGrid(metadata: any): any {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return metadata;
  const { grid: _grid, ...rest } = metadata;
  return rest;
}

// Read a stored value back, or null if it is not a usable grid. Stored jsonb
// is never trusted as-is. Clients draw one shape per cell, so a grid that is too
// large, or whose ranges leave the grid or overlap, would freeze the map.
export function parseSiteGrid(value: unknown): SiteGridConfig | null {
  const g = value as SiteGridConfig;
  if (!g || typeof g !== 'object') return null;
  if (!Array.isArray(g.origin) || !Array.isArray(g.step) || !Array.isArray(g.mask)) return null;
  if (!Number.isInteger(g.cols) || !Number.isInteger(g.rows) || g.cols < 1 || g.rows < 1) return null;
  if (g.cols * g.rows > SITE_GRID_MAX_CELLS) return null;
  if (!(g.step[0] > 0) || !(g.step[1] > 0)) return null;
  if (g.mask.length > g.rows || !g.mask.every((ranges) => isRowMask(ranges, g.cols))) return null;
  return g;
}
