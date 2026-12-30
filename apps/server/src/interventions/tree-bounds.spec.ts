import { InterventionsService } from './interventions.service';

// The bounds came out as the whole world for every intervention, because the
// trees' points were passed where objects with a `location` are expected.

const point = (lng: number, lat: number) => ({ type: 'Point', coordinates: [lng, lat] });
const ring = [[10, 50], [10.2, 50], [10.2, 50.1], [10, 50.1], [10, 50]];
const polygon = { type: 'Polygon', coordinates: [ring] };

const service = new InterventionsService({} as any, {} as any);
const boundsOf = (points: any[], shape: any = polygon) =>
  (service as any).treeBounds(points.map((location) => ({ location })), shape);

describe('map bounds of one intervention', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => { warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined); });
  afterEach(() => warn.mockRestore());

  it('goes around the trees', () => {
    const { bounds, center } = boundsOf([point(10.05, 50.02), point(10.06, 50.04)]);
    expect(center[0]).toBeCloseTo(10.055);
    expect(center[1]).toBeCloseTo(50.03);
    expect(bounds[0]).toBeLessThan(10.05);
    expect(bounds[1]).toBeLessThan(50.02);
    expect(bounds[2]).toBeGreaterThan(10.06);
    expect(bounds[3]).toBeGreaterThan(50.04);
    expect(bounds[2] - bounds[0]).toBeLessThan(0.1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('leaves out trees without a position', () => {
    expect(boundsOf([null, point(10.05, 50.02)])).toEqual(boundsOf([point(10.05, 50.02)]));
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['a polygon', polygon, [10.1, 50.05]],
    ['two polygons', { type: 'MultiPolygon', coordinates: [[ring], [ring.map(([x, y]) => [x + 1, y])]] }, [10.6, 50.05]],
    ['a point', point(10, 50), [10, 50]],
  ])('uses %s when no tree has a position', (_name, shape, middle) => {
    for (const trees of [[], [null]]) {
      const { center } = boundsOf(trees, shape);
      expect(center[0]).toBeCloseTo(middle[0]);
      expect(center[1]).toBeCloseTo(middle[1]);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('stays on the map when there is no position at all', () => {
    expect(boundsOf([], null).bounds).toEqual([-180, -85, 180, 85]);
  });
});
