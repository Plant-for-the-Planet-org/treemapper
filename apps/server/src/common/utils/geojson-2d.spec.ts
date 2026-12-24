import { to2DGeoJSON } from './geojson-2d';

describe('to2DGeoJSON', () => {
  it('drops heights at any depth', () => {
    expect(to2DGeoJSON({ type: 'Point', coordinates: [10, 20, 0] })).toEqual({ type: 'Point', coordinates: [10, 20] });
    const ring = [[0, 0, 5], [1, 0, 5], [1, 1, 5], [0, 0, 5]];
    const flat = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
    expect(to2DGeoJSON({ type: 'Feature', properties: { a: 1 }, geometry: { type: 'Polygon', coordinates: [ring] } }))
      .toEqual({ type: 'Feature', properties: { a: 1 }, geometry: flat });
    expect(to2DGeoJSON({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] } }] }))
      .toEqual({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: flat }] });
  });

  it('leaves other input alone', () => {
    expect(to2DGeoJSON(null)).toBeNull();
    expect(to2DGeoJSON(undefined)).toBeUndefined();
    expect(to2DGeoJSON({ type: 'Point' })).toEqual({ type: 'Point' });
  });
});
