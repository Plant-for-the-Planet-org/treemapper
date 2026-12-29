import { buildMask, cellLabel, columnLabel, gridStep, parseSiteGrid, withoutGrid } from './site-grid';

describe('site grid', () => {
  it('labels columns in bijective base 26', () => {
    expect(columnLabel(0)).toBe('A');
    expect(columnLabel(25)).toBe('Z');
    expect(columnLabel(26)).toBe('AA');
    expect(columnLabel(27)).toBe('AB');
    expect(columnLabel(51)).toBe('AZ');
    expect(columnLabel(52)).toBe('BA');
    expect(columnLabel(701)).toBe('ZZ');
    expect(columnLabel(702)).toBe('AAA');
  });

  it('numbers rows from 1 at the south', () => {
    expect(cellLabel(3, 3)).toBe('D4');
    expect(cellLabel(0, 0)).toBe('A1');
  });

  it('packs cells into per-row inclusive ranges', () => {
    const mask = buildMask(3, [
      { r: 0, c: 2 }, { r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 5 },
      { r: 2, c: 4 },
    ]);
    expect(mask).toEqual([[0, 2, 5, 5], [], [4, 4]]);
  });

  it('makes 100 m cells roughly square on the ground', () => {
    const [dLon, dLat] = gridStep(100, 60);
    expect(dLat).toBeCloseTo(100 / 111320, 10);
    expect(dLon).toBeCloseTo(2 * dLat, 6); // cos(60) = 0.5
  });

  it('rejects malformed stored grids', () => {
    expect(parseSiteGrid(null)).toBeNull();
    expect(parseSiteGrid({ origin: [0, 0], step: [0, 1], mask: [], cols: 1, rows: 1 })).toBeNull();
    expect(parseSiteGrid({ origin: [0, 0], step: [1, 1], mask: [], cols: 0, rows: 1 })).toBeNull();
    expect(parseSiteGrid({ origin: [0, 0], step: [1, 1], mask: [[]], cols: 1, rows: 1 })).not.toBeNull();
  });

  it('rejects a stored grid that would draw too much', () => {
    const grid = (over: object) => parseSiteGrid({ origin: [0, 0], step: [1, 1], mask: [[0, 1, 3, 3]], cols: 4, rows: 2, ...over });
    expect(grid({})).not.toBeNull();
    expect(grid({ cols: 200, rows: 100 })).not.toBeNull();
    expect(grid({ cols: 201, rows: 100 })).toBeNull();
    expect(grid({ cols: 1.5 })).toBeNull();
    expect(grid({ mask: [[0, 1e9]] })).toBeNull();
    expect(grid({ mask: [[0, 3, 0, 3]] })).toBeNull();
    expect(grid({ mask: [[2, 1]] })).toBeNull();
    expect(grid({ mask: [[0]] })).toBeNull();
    expect(grid({ mask: ['0,1'] })).toBeNull();
    expect(grid({ mask: [[], [], []] })).toBeNull();
  });

  it('takes no grid from a client', () => {
    expect(withoutGrid({ grid: { cols: 1 }, app: { location: 1 } })).toEqual({ app: { location: 1 } });
    expect(withoutGrid(undefined)).toBeUndefined();
    expect(withoutGrid(null)).toBeNull();
  });
});
