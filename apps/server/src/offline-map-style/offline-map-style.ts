// Builds the map style an offline area is downloaded from.
//
// Why this exists at all: MapLibre's offline downloader takes a style *URL*,
// never a style object, and on Android it fetches that URL through OkHttp,
// which drops anything that is not http(s) without an error (the pack then
// sits "active" forever). So the mobile app cannot point a download at a style
// file it wrote to the phone. It asks this endpoint instead, passing the tile
// and glyph templates from its own live map styles.
//
// The templates must reach the downloader byte for byte: offline tiles are
// stored under their URL template, and the live map only finds them offline if
// it asks for the very same string. That is why the app sends them and this
// file echoes them, rather than the server keeping its own copy that could
// drift from the app's.
//
// The output is a style used only for downloading. It is never drawn, so the
// layers are the minimum that makes the downloader fetch what we want: every
// source in a style is downloaded whether or not a layer uses it, and glyphs
// are fetched for each font stack named by a symbol layer that has a
// text-field. Nothing here fetches anything; it only emits JSON.

// Only these tile hosts can appear in a style built here. A new basemap
// provider means adding its host on purpose, not passing any URL through.
export const OFFLINE_STYLE_ALLOWED_HOSTS = ['arcgis.com', 'arcgisonline.com'];

const MAX_TEMPLATE_LENGTH = 512;
const MAX_FONT_STACKS = 12;
const MAX_FONT_NAME_LENGTH = 100;
// A source-layer no basemap has, so the helper layers can never draw.
const UNUSED_SOURCE_LAYER = 'treemapper-offline-unused';

export interface OfflineMapStyleQuery {
  raster?: string;
  rasterTileSize?: string;
  rasterMaxZoom?: string;
  vector?: string;
  vectorMaxZoom?: string;
  glyphs?: string;
  fonts?: string;
}

export class OfflineMapStyleError extends Error {}

interface RasterSource {
  type: 'raster';
  tiles: string[];
  tileSize: number;
  minzoom: number;
  maxzoom: number;
}

interface VectorSource {
  type: 'vector';
  tiles: string[];
  minzoom: number;
  maxzoom: number;
}

interface StyleLayer {
  id: string;
  type: 'raster' | 'fill' | 'symbol';
  source: string;
  'source-layer'?: string;
  layout?: { 'text-field': string; 'text-font': string[] };
}

export interface OfflineMapStyle {
  version: 8;
  name: string;
  glyphs?: string;
  sources: { imagery?: RasterSource; basemap?: VectorSource };
  layers: StyleLayer[];
}

const isAllowedHost = (host: string): boolean =>
  OFFLINE_STYLE_ALLOWED_HOSTS.some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`),
  );

const checkTemplate = (
  name: string,
  value: string,
  placeholders: string[],
): string => {
  if (value.length > MAX_TEMPLATE_LENGTH) {
    throw new OfflineMapStyleError(`${name} is too long`);
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\s]/.test(value)) {
    throw new OfflineMapStyleError(`${name} contains spaces or control characters`);
  }
  let url: URL;
  try {
    // The placeholders are not valid URL characters on their own; swap them
    // out only to parse, so the template itself goes back unchanged.
    url = new URL(value.replace(/[{}]/g, ''));
  } catch {
    throw new OfflineMapStyleError(`${name} is not a URL`);
  }
  if (url.protocol !== 'https:') {
    throw new OfflineMapStyleError(`${name} must use https`);
  }
  if (url.username || url.password) {
    throw new OfflineMapStyleError(`${name} must not carry credentials`);
  }
  if (!isAllowedHost(url.hostname.toLowerCase())) {
    throw new OfflineMapStyleError(`${name} host is not allowed`);
  }
  for (const placeholder of placeholders) {
    if (!value.includes(placeholder)) {
      throw new OfflineMapStyleError(`${name} must contain ${placeholder}`);
    }
  }
  return value;
};

const parseInteger = (
  name: string,
  value: string | undefined,
  fallback: number,
  allowed: (n: number) => boolean,
): number => {
  if (value === undefined || value === '') return fallback;
  if (!/^\d+$/.test(value)) {
    throw new OfflineMapStyleError(`${name} must be a whole number`);
  }
  const n = Number(value);
  if (!allowed(n)) {
    throw new OfflineMapStyleError(`${name} is out of range`);
  }
  return n;
};

const isZoom = (n: number) => n >= 0 && n <= 24;

// `fonts` is a list of font stacks separated by "|", each stack a list of
// font names separated by "," (the same join MapLibre uses in glyph URLs).
const parseFontStacks = (value: string): string[][] => {
  const stacks = value
    .split('|')
    .map((stack) =>
      stack
        .split(',')
        .map((font) => font.trim())
        .filter(Boolean),
    )
    .filter((stack) => stack.length > 0);
  if (stacks.length === 0) {
    throw new OfflineMapStyleError('fonts is empty');
  }
  if (stacks.length > MAX_FONT_STACKS) {
    throw new OfflineMapStyleError('too many fonts');
  }
  for (const stack of stacks) {
    for (const font of stack) {
      // eslint-disable-next-line no-control-regex
      if (font.length > MAX_FONT_NAME_LENGTH || /[\u0000-\u001f\u007f{}]/.test(font)) {
        throw new OfflineMapStyleError('fonts contains an invalid name');
      }
    }
  }
  return stacks;
};

// A repeated query parameter arrives as an array; refuse it rather than
// guess which copy was meant.
const single = (name: string, value: unknown): string | undefined => {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string') {
    throw new OfflineMapStyleError(`${name} must be given once`);
  }
  return value;
};

export const buildOfflineMapStyle = (input: OfflineMapStyleQuery): OfflineMapStyle => {
  const query: OfflineMapStyleQuery = {};
  for (const key of Object.keys(input ?? {}) as (keyof OfflineMapStyleQuery)[]) {
    query[key] = single(key, input[key]);
  }

  const raster = query.raster
    ? checkTemplate('raster', query.raster, ['{z}', '{x}', '{y}'])
    : undefined;
  const vector = query.vector
    ? checkTemplate('vector', query.vector, ['{z}', '{x}', '{y}'])
    : undefined;
  const glyphs = query.glyphs
    ? checkTemplate('glyphs', query.glyphs, ['{fontstack}', '{range}'])
    : undefined;

  if (!raster && !vector) {
    throw new OfflineMapStyleError('raster or vector is required');
  }

  const fontStacks = query.fonts ? parseFontStacks(query.fonts) : [];
  if (fontStacks.length > 0 && (!glyphs || !vector)) {
    // Symbol layers need a vector source, and fonts mean nothing without a
    // glyph URL to fetch them from.
    throw new OfflineMapStyleError('fonts needs both glyphs and vector');
  }

  const sources: OfflineMapStyle['sources'] = {};
  const layers: StyleLayer[] = [];

  if (raster) {
    sources.imagery = {
      type: 'raster',
      tiles: [raster],
      // Must equal the live map's tileSize: it decides which zoom of tile the
      // map asks for, so a mismatch saves tiles the map never requests.
      tileSize: parseInteger('rasterTileSize', query.rasterTileSize, 256, (n) => n === 256 || n === 512),
      minzoom: 0,
      maxzoom: parseInteger('rasterMaxZoom', query.rasterMaxZoom, 22, isZoom),
    };
    layers.push({ id: 'imagery', type: 'raster', source: 'imagery' });
  }

  if (vector) {
    sources.basemap = {
      type: 'vector',
      tiles: [vector],
      minzoom: 0,
      // Past the basemap's own max zoom the live map overscales; saving
      // deeper tiles would only collect empty answers.
      maxzoom: parseInteger('vectorMaxZoom', query.vectorMaxZoom, 22, isZoom),
    };
    layers.push({
      id: 'basemap',
      type: 'fill',
      source: 'basemap',
      'source-layer': UNUSED_SOURCE_LAYER,
    });
    fontStacks.forEach((stack, index) => {
      layers.push({
        id: `glyphs-${index}`,
        type: 'symbol',
        source: 'basemap',
        'source-layer': UNUSED_SOURCE_LAYER,
        // A constant text-field is what makes the downloader collect this
        // layer's font stack; the text itself is never drawn.
        layout: { 'text-field': '.', 'text-font': stack },
      });
    });
  }

  return {
    version: 8,
    name: 'TreeMapper offline area',
    ...(glyphs ? { glyphs } : {}),
    sources,
    layers,
  };
};
