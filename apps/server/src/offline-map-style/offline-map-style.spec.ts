import {
  buildOfflineMapStyle,
  OfflineMapStyleError,
  OfflineMapStyleQuery,
} from './offline-map-style';

const RASTER =
  'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const VECTOR =
  'https://basemaps.arcgis.com/arcgis/rest/services/World_Basemap_v2/VectorTileServer/tile/{z}/{y}/{x}.pbf';
const GLYPHS =
  'https://basemaps.arcgis.com/arcgis/rest/services/World_Basemap_v2/VectorTileServer/resources/fonts/{fontstack}/{range}.pbf';

const fails = (query: Record<string, unknown>, message: RegExp) => {
  const input = query as OfflineMapStyleQuery;
  expect(() => buildOfflineMapStyle(input)).toThrow(OfflineMapStyleError);
  expect(() => buildOfflineMapStyle(input)).toThrow(message);
};

describe('buildOfflineMapStyle', () => {
  it('echoes the templates byte for byte, since offline tiles are keyed by them', () => {
    const style = buildOfflineMapStyle({ raster: RASTER, vector: VECTOR, glyphs: GLYPHS });
    expect(style.version).toBe(8);
    expect(style.sources.imagery?.tiles).toEqual([RASTER]);
    expect(style.sources.basemap?.tiles).toEqual([VECTOR]);
    expect(style.glyphs).toBe(GLYPHS);
  });

  it('defaults the raster tile size to 256 and takes the max zooms given', () => {
    const style = buildOfflineMapStyle({
      raster: RASTER,
      rasterMaxZoom: '24',
      vector: VECTOR,
      vectorMaxZoom: '15',
    });
    expect(style.sources.imagery?.tileSize).toBe(256);
    expect(style.sources.imagery?.maxzoom).toBe(24);
    expect(style.sources.basemap?.maxzoom).toBe(15);
  });

  it('adds one symbol layer per font stack so the downloader fetches its glyphs', () => {
    const style = buildOfflineMapStyle({
      vector: VECTOR,
      glyphs: GLYPHS,
      fonts: 'Ubuntu Regular|Ubuntu Bold| |Noto Sans Regular,Arial Unicode MS Regular',
    });
    const symbols = style.layers.filter((l) => l.type === 'symbol');
    expect(symbols.map((l) => l.layout?.['text-font'])).toEqual([
      ['Ubuntu Regular'],
      ['Ubuntu Bold'],
      ['Noto Sans Regular', 'Arial Unicode MS Regular'],
    ]);
    // A text-field must be set, or MapLibre collects no font stack from it.
    for (const layer of symbols) expect(layer.layout?.['text-field']).toBeTruthy();
  });

  it('builds a raster-only style', () => {
    const style = buildOfflineMapStyle({ raster: RASTER });
    expect(Object.keys(style.sources)).toEqual(['imagery']);
    expect(style.glyphs).toBeUndefined();
  });

  it('needs at least one tile source', () => {
    fails({}, /raster or vector is required/);
    fails({ glyphs: GLYPHS }, /raster or vector is required/);
  });

  it('refuses hosts outside the allow list, including look-alikes', () => {
    fails({ raster: 'https://tiles.example.com/{z}/{x}/{y}.png' }, /host is not allowed/);
    fails({ raster: 'https://evilarcgis.com/{z}/{x}/{y}' }, /host is not allowed/);
    fails({ raster: 'https://arcgis.com.evil.net/{z}/{x}/{y}' }, /host is not allowed/);
  });

  it('refuses plain http, credentials, whitespace and missing placeholders', () => {
    fails({ raster: RASTER.replace('https', 'http') }, /must use https/);
    fails({ raster: 'https://user:pw@basemaps.arcgis.com/{z}/{x}/{y}' }, /credentials/);
    fails({ raster: `${RASTER} ` }, /spaces/);
    fails({ raster: 'https://basemaps.arcgis.com/tile/{z}/{y}' }, /must contain \{x\}/);
    fails({ vector: VECTOR, glyphs: 'https://basemaps.arcgis.com/fonts/{range}.pbf' }, /\{fontstack\}/);
    fails({ raster: 'not a url {z}{x}{y}' }, /spaces|not a URL/);
  });

  it('refuses fonts without glyphs or without a vector source', () => {
    fails({ vector: VECTOR, fonts: 'Ubuntu Regular' }, /fonts needs both/);
    fails({ raster: RASTER, glyphs: GLYPHS, fonts: 'Ubuntu Regular' }, /fonts needs both/);
  });

  it('refuses odd numbers and repeated parameters', () => {
    fails({ raster: RASTER, rasterTileSize: '300' }, /out of range/);
    fails({ raster: RASTER, rasterMaxZoom: '30' }, /out of range/);
    fails({ raster: RASTER, rasterMaxZoom: '-1' }, /whole number/);
    fails({ raster: [RASTER, RASTER] }, /must be given once/);
  });

  it('caps the length of a template', () => {
    fails({ raster: `https://basemaps.arcgis.com/${'a'.repeat(600)}/{z}/{x}/{y}` }, /too long/);
  });
});
