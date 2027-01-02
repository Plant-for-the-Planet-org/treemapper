/**
 * Contract for the public, unauthenticated project page (`GET /api/public-page/:slug`).
 *
 * One aggregate shape feeds every theme. A theme decides which parts of this
 * object it renders and in what order; it never asks for anything extra. Keep
 * it that way: adding a fifth theme should be a web-only change.
 */

export const PUBLIC_PAGE_THEMES = ['report', 'story', 'full', 'academy'] as const;
export type PublicPageTheme = (typeof PUBLIC_PAGE_THEMES)[number];

export const PUBLIC_PAGE_GEO_DETAIL = ['site', 'fuzzed', 'exact'] as const;
export type PublicPageGeoDetail = (typeof PUBLIC_PAGE_GEO_DETAIL)[number];

/**
 * Every block a page can be built from.
 *
 * The server never renders one. It keeps this list so a stored layout can be
 * validated on the way in and cleaned on the way out, which is what stops a
 * hand-edited jsonb value from breaking a published page.
 *
 * **Mirrored** in `apps/web/src/components/public-page/types.ts`. Change one,
 * change the other.
 */
export const PUBLIC_PAGE_BLOCK_IDS = [
  'hero',
  'anchorNav',
  'numbers',
  'verification',
  'narrative',
  'map',
  'photos',
  'species',
  'monitoring',
  'work',
  'timeline',
  'people',
  'badges',
  'text',
  'image',
  'detailSeam',
  'data',
  'share',
  'footer',
  // Layout and free content, for the flexible editor.
  'columns',
  'heading',
  'richText',
  'button',
  'quote',
  'divider',
  'spacer',
  'video',
  'gallery',
  'imageText',
  'stat',
  'customStat',
  'faq',
  'logos',
  'contact',
] as const;
export type PublicPageBlockId = (typeof PUBLIC_PAGE_BLOCK_IDS)[number];

export const PUBLIC_PAGE_SURFACES = ['base', 'detail'] as const;
export type PublicPageSurface = (typeof PUBLIC_PAGE_SURFACES)[number];

/**
 * Every block on a page, the ones inside columns included. Enough for a long,
 * rich page, far below anything that would hurt one.
 */
export const PUBLIC_PAGE_MAX_BLOCKS = 80;
/** A columns block holds at most this many columns. */
export const PUBLIC_PAGE_MAX_COLUMNS = 4;
/**
 * Blocks that only make sense on the page itself, never inside a column.
 * `columns` is here so columns never nest. Mirrored as `rootOnly` in the
 * web catalogue (`layout.ts`).
 */
export const PUBLIC_PAGE_ROOT_ONLY_BLOCK_IDS: readonly PublicPageBlockId[] = [
  'hero',
  'anchorNav',
  'detailSeam',
  'footer',
  'columns',
];
export const PUBLIC_PAGE_LABEL_MAX = 60;
export const PUBLIC_PAGE_URL_MAX = 500;
export const PUBLIC_PAGE_SHORT_MAX = 160;
export const PUBLIC_PAGE_CITE_MAX = 120;
export const PUBLIC_PAGE_STAT_VALUE_MAX = 24;
export const PUBLIC_PAGE_EMAIL_MAX = 120;
export const PUBLIC_PAGE_PHONE_MAX = 40;
export const PUBLIC_PAGE_ITEM_KEY_MAX = 40;
/** Most entries in a list block (gallery, questions, logos). */
export const PUBLIC_PAGE_ITEMS_MAX = 20;
export const PUBLIC_PAGE_TEXT_HEADING_MAX = 120;
export const PUBLIC_PAGE_TEXT_BODY_MAX = 2000;
export const PUBLIC_PAGE_BLOCK_KEY_MAX = 64;
export const PUBLIC_PAGE_BLOCK_VARIANT_MAX = 32;
export const PUBLIC_PAGE_IMAGE_CAPTION_MAX = 200;
export const PUBLIC_PAGE_IMAGE_ALT_MAX = 200;

/**
 * The only image value a public page will store: a bare filename in the exact
 * shape `R2Service.generatePresignedUrl` produces (`<ms timestamp>-<random>.<ext>`),
 * uploaded to the `project` folder.
 *
 * This is a security boundary, not tidiness. The web's `cdnUrl` passes any
 * `http(s)://` value through unchanged, so accepting a free string here would
 * let a stored layout point a public page at any image on the internet. HEIC
 * and HEIF are left out even though uploads allow them: browsers do not render
 * them, so they could only ever show as a broken image.
 *
 * **Mirrored** in `apps/web/src/components/public-page/types.ts`.
 */
export const PUBLIC_PAGE_IMAGE_FILENAME = /^\d{10,16}-[a-z0-9]{1,12}\.(jpg|jpeg|png|gif|webp)$/;

export function isPublicPageImage(value: unknown): value is string {
  return typeof value === 'string' && PUBLIC_PAGE_IMAGE_FILENAME.test(value);
}

/** Most photos a project can choose for the "From the field" block. */
export const PUBLIC_PAGE_PHOTO_PICKS_MAX = 12;

/** Where a photo lives in storage. `project` is an upload made for the page. */
export const PUBLIC_PAGE_PHOTO_FOLDERS = ['tree', 'intervention', 'site', 'project'] as const;
export type PublicPagePhotoFolder = (typeof PUBLIC_PAGE_PHOTO_FOLDERS)[number];

/**
 * A field photo's stored filename. Looser than `PUBLIC_PAGE_IMAGE_FILENAME`
 * because migrated records carry older naming schemes, but still a bare
 * filename: no slash, no colon, so it can never be a URL or a path. A picked
 * field photo is also checked against the project's own published records
 * every time the page is built, which is the check that actually matters.
 */
export const PUBLIC_PAGE_FIELD_PHOTO_FILENAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,200}\.(jpg|jpeg|png|gif|webp)$/i;

/**
 * The stored value if it is a bare image filename, otherwise null.
 *
 * Image columns written by older code accept any string, so a full URL can be
 * sitting in `project.image`, `user.image`, a tree or a gallery row. The web
 * `cdnUrl` passes `http(s)://` values through untouched, so publishing one
 * would put a third-party image (a tracking pixel, or a picture swapped after
 * review) on a public page. Everything the page shows goes through here.
 * An avatar from a social login is a URL by design; it simply is not shown
 * here and the page falls back to initials.
 */
export function storedImageOrNull(value: unknown): string | null {
  return typeof value === 'string' && PUBLIC_PAGE_FIELD_PHOTO_FILENAME.test(value) ? value : null;
}

/**
 * One photo chosen for the photos block. `caption` replaces the automatic
 * one (species, intervention type or site name) when set.
 */
export interface PublicPagePhotoPick {
  folder: PublicPagePhotoFolder;
  image: string;
  caption?: string;
}

export function isPublicPagePhotoPick(value: unknown): value is PublicPagePhotoPick {
  if (!value || typeof value !== 'object') return false;
  const pick = value as Partial<PublicPagePhotoPick>;
  if (!PUBLIC_PAGE_PHOTO_FOLDERS.includes(pick.folder as PublicPagePhotoFolder)) return false;
  // An upload made for the page follows the strict rule; field photos the looser one.
  return pick.folder === 'project'
    ? isPublicPageImage(pick.image)
    : typeof pick.image === 'string' && PUBLIC_PAGE_FIELD_PHOTO_FILENAME.test(pick.image);
}

/** Lookup key for a pick in `PublicProjectPage.photoPicks`. */
export function photoPickKey(pick: { folder: string; image: string }): string {
  return `${pick.folder}/${pick.image}`;
}

/** Project figures a single-figure block can show. */
export const PUBLIC_PAGE_STAT_METRICS = [
  'trees',
  'hectares',
  'sites',
  'species',
  'contributors',
  'interventions',
  'monitoringPlots',
  'survival',
] as const;
export type PublicPageStatMetric = (typeof PUBLIC_PAGE_STAT_METRICS)[number];

/** How a columns block splits its width. The number of parts is the column count. */
export const PUBLIC_PAGE_COLUMN_RATIOS = [
  '1-1',
  '2-1',
  '1-2',
  '1-1-1',
  '2-1-1',
  '1-2-1',
  '1-1-2',
  '1-1-1-1',
] as const;
export type PublicPageColumnRatio = (typeof PUBLIC_PAGE_COLUMN_RATIOS)[number];

export const PUBLIC_PAGE_VALIGNS = ['start', 'center', 'end'] as const;
export const PUBLIC_PAGE_STYLE_WIDTHS = ['narrow', 'normal', 'wide', 'full'] as const;
export const PUBLIC_PAGE_STYLE_ALIGNS = ['left', 'center', 'right'] as const;
export const PUBLIC_PAGE_STYLE_SHADOWS = ['none', 'sm', 'md', 'lg'] as const;
export const PUBLIC_PAGE_STYLE_HIDE_ON = ['mobile', 'desktop'] as const;

/** Numeric limits on a block style. Mirrored as `STYLE_LIMITS` in the web's `style.ts`. */
export const PUBLIC_PAGE_STYLE_LIMITS = {
  padding: 240,
  margin: 240,
  border: 12,
  radius: 64,
  scaleMin: 75,
  scaleMax: 150,
  overlay: 90,
} as const;

/** A colour a person picked. Hex only, so a stored value can never become free CSS. */
export const PUBLIC_PAGE_HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
/** An in-page anchor name: lower case letters, numbers and dashes. */
export const PUBLIC_PAGE_ANCHOR = /^[a-z0-9][a-z0-9-]{0,39}$/;
/** Loose but bounded: something@something, no spaces or markup characters. */
export const PUBLIC_PAGE_EMAIL = /^[^\s<>"'@]+@[^\s<>"'@]+$/;
export const PUBLIC_PAGE_PHONE = /^\+?[0-9 ()-]{3,30}$/;

/**
 * A link a person typed, made safe: http(s), mailto, tel, or an in-page
 * `#anchor`. Anything else (`javascript:`, `data:`, relative paths) is null.
 * **Mirrored** as `safeHref` in the web's `types.ts`, which applies it again
 * on render.
 */
export function safePublicPageHref(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (!v || v.length > PUBLIC_PAGE_URL_MAX) return null;
  if (/^#[A-Za-z0-9_-]{1,60}$/.test(v)) return v;
  if (/^mailto:[^\s<>"']+@[^\s<>"']+$/i.test(v)) return v;
  if (/^tel:\+?[0-9 ()-]{3,30}$/i.test(v)) return v;
  try {
    const url = new URL(v);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.toString();
  } catch {
    // Not a URL.
  }
  return null;
}

/**
 * True for a YouTube or Vimeo video address. The page builds the embed URL
 * itself from the id; this only decides whether the stored value is kept.
 */
export function isPublicPageVideoUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  const host = url.hostname.replace(/^www\.|^m\./, '');
  const youtubeId = /^[A-Za-z0-9_-]{11}$/;
  if (host === 'youtu.be') return youtubeId.test(url.pathname.slice(1));
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id =
      url.searchParams.get('v') ?? url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1] ?? '';
    return youtubeId.test(id);
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') return /\d{6,12}/.test(url.pathname);
  return false;
}

/** One entry in a list block: a gallery photo, a question, a partner logo. */
export interface PublicPageContentItem {
  key: string;
  title?: string;
  body?: string;
  /** Uploaded filename, same rule as `image`. */
  image?: string;
  url?: string;
}

/**
 * Visual overrides on one block. Every value is checked and clamped by
 * `sanitizePublicPageBlockStyle`; the web applies it through CSS custom
 * properties and never as a free style string.
 */
export interface PublicPageBlockStyle {
  background?: string;
  text?: string;
  accent?: string;
  backgroundImage?: string;
  overlay?: number;
  boxed?: boolean;
  width?: (typeof PUBLIC_PAGE_STYLE_WIDTHS)[number];
  align?: (typeof PUBLIC_PAGE_STYLE_ALIGNS)[number];
  paddingTop?: number;
  paddingBottom?: number;
  paddingX?: number;
  marginTop?: number;
  marginBottom?: number;
  borderWidth?: number;
  borderColor?: string;
  radius?: number;
  shadow?: (typeof PUBLIC_PAGE_STYLE_SHADOWS)[number];
  scale?: number;
  hideOn?: (typeof PUBLIC_PAGE_STYLE_HIDE_ON)[number];
  anchor?: string;
}

/**
 * One block in a saved arrangement.
 *
 * `key` identifies the instance, not the kind, because a theme may place the
 * same block twice and the editor needs a stable handle for each copy.
 *
 * `content` is where a person supplies what is shown: words, links, uploaded
 * images, a chosen figure. Text is rendered as text nodes (or through the
 * web's `RichText`, which builds nodes, never HTML); every image is a
 * filename checked by `isPublicPageImage`; links are kept only when
 * `safePublicPageHref` accepts them.
 */
export interface PublicPageBlockContent {
  heading?: string;
  body?: string;
  image?: string;
  caption?: string;
  alt?: string;
  /** The photos block's chosen photos, in order. Absent means pick automatically. */
  photos?: PublicPagePhotoPick[];
  label?: string;
  url?: string;
  cite?: string;
  metric?: PublicPageStatMetric;
  value?: string;
  hint?: string;
  /** Heading level, 1 to 3. */
  level?: number;
  /** Spacer height in px. */
  size?: number;
  email?: string;
  phone?: string;
  ratio?: PublicPageColumnRatio;
  gap?: number;
  valign?: (typeof PUBLIC_PAGE_VALIGNS)[number];
  items?: PublicPageContentItem[];
}

export interface PublicPageBlock {
  id: PublicPageBlockId;
  key: string;
  variant?: string;
  surface?: PublicPageSurface;
  content?: PublicPageBlockContent;
  style?: PublicPageBlockStyle;
  /** The columns block's children, one list per column. One level deep only. */
  columns?: PublicPageBlock[][];
}

/**
 * Saved arrangements, one per theme.
 *
 * Per theme rather than shared, because a block's variant is a theme decision
 * (`numbers` is 'display' in Story and 'rules' in Report) and the Full theme
 * splits its blocks across two background surfaces. A theme with no entry here
 * renders its own default list, so this stays an override and never a
 * requirement.
 */
export type PublicPageLayouts = Partial<Record<PublicPageTheme, PublicPageBlock[]>>;

/**
 * Stored under `project.metadata.publicPage`. Jsonb rather than its own column
 * while the shape is still moving; promote it once it settles.
 *
 * `enabled` defaults to **false** and must be set deliberately. It is not
 * `project.isPublic`, which defaults to true on every row and would put every
 * project on the open internet the day this ships.
 */
export interface PublicPageSettings {
  enabled: boolean;
  theme: PublicPageTheme;
  /** Only 'site' is implemented. The other two are reserved. */
  geoDetail: PublicPageGeoDetail;
  /** Opt in to naming contributors. Off means the count only, no initials. */
  showContributorNames: boolean;
  /**
   * Per-theme block arrangements. Empty means every theme renders its own
   * default list, which is the state every project starts in.
   */
  layouts: PublicPageLayouts;
  /**
   * A cover chosen for this page alone. Wins over `project.image` and the
   * project gallery; null means "pick automatically". Shared by all themes,
   * because a cover belongs to the project, not to a layout.
   */
  coverImage: string | null;
}

export const DEFAULT_PUBLIC_PAGE_SETTINGS: PublicPageSettings = {
  enabled: false,
  theme: 'full',
  geoDetail: 'site',
  showContributorNames: false,
  layouts: {},
  coverImage: null,
};

export interface PublicPageTotals {
  trees: number;
  hectares: number;
  sites: number;
  species: number;
  /**
   * How many species rows carry sourced biodiversity data. Zero means the
   * native and conservation figures below say nothing, and the page must not
   * print them. See `loadSpecies` for what counts as sourced.
   */
  speciesAssessed: number;
  nativeSpecies: number;
  threatenedSpecies: number;
  monitoringPlots: number;
  contributors: number;
  interventions: number;
}

/** The trust line. Shares of recorded trees that carry each kind of evidence. */
export interface PublicPageVerification {
  total: number;
  withLocation: number;
  withPhoto: number;
  capturedOnSite: number;
}

export interface PublicPageSiteMonitoring {
  uid: string;
  name: string;
  trees: number;
  remeasured: number;
  alive: number;
  lastCheckedAt: string | null;
}

export interface PublicPageMonitoring {
  remeasured: number;
  alive: number;
  lastCheckedAt: string | null;
  perSite: PublicPageSiteMonitoring[];
}

export interface PublicPageSpecies {
  uid: string | null;
  scientificName: string | null;
  commonName: string | null;
  trees: number;
  isNative: boolean | null;
  isEndangered: boolean | null;
  pollinatorFriendly: boolean | null;
  conservationStatus: string | null;
  image: string | null;
}

export interface PublicPageWorkItem {
  type: string;
  trees: number;
  records: number;
}

export interface PublicPageInterventionMix {
  /** Types that registered trees, biggest first. */
  planting: PublicPageWorkItem[];
  /** Types that planted nothing: fire patrol, fencing, invasive removal. */
  other: PublicPageWorkItem[];
}

export interface PublicPageTimelinePoint {
  /** `2025-Q1` */
  period: string;
  year: number;
  quarter: number;
  trees: number;
}

export interface PublicPagePhoto {
  /** Raw stored filename. The web app turns it into a CDN url. */
  image: string;
  folder: PublicPagePhotoFolder;
  caption: string | null;
  takenAt: string | null;
}

export interface PublicPagePerson {
  initials: string;
  /** Null for a private profile. */
  name: string | null;
  image: string | null;
}

export interface PublicPageProject {
  uid: string;
  slug: string | null;
  name: string;
  description: string | null;
  purpose: string | null;
  ecosystem: string | null;
  country: string | null;
  website: string | null;
  image: string | null;
  /** Project tree target, drives the Academy theme's goal bar. */
  target: number | null;
  startedAt: string | null;
}

export interface PublicPageOrganization {
  name: string;
  image: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  website: string | null;
}

export interface PublicProjectPage {
  theme: PublicPageTheme;
  geoDetail: PublicPageGeoDetail;
  /**
   * Preview only, never on the public payload. A preview renders whichever
   * theme was asked for, so `theme` cannot say which one the project has
   * chosen; this does, so the preview can mark the right one.
   */
  preview?: { savedTheme: PublicPageTheme; enabled: boolean };
  /**
   * The arrangement this project saved for the theme being rendered, or null
   * to use the theme's own default list. The web app owns what each block
   * looks like; the server only carries the order.
   */
  layout: PublicPageBlock[] | null;
  /** When this snapshot was built. Rendered on every theme's footer. */
  snapshotAt: string;
  project: PublicPageProject;
  organization: PublicPageOrganization;
  totals: PublicPageTotals;
  verification: PublicPageVerification;
  monitoring: PublicPageMonitoring;
  species: PublicPageSpecies[];
  work: PublicPageInterventionMix;
  timeline: PublicPageTimelinePoint[];
  /** Polygons only while `geoDetail` is 'site'. Never individual trees. */
  sites: {
    type: 'FeatureCollection';
    features: Array<{
      type: 'Feature';
      properties: { uid: string; name: string; hectares: number | null };
      geometry: unknown;
    }>;
  };
  photos: PublicPagePhoto[];
  /**
   * The photos block's chosen photos that passed the check, keyed by
   * `photoPickKey`. A pick missing from here (deleted, unapproved, or never
   * this project's) is simply not shown. Only the rendered theme's layout is
   * resolved, so this is empty for a project that never chose photos.
   */
  photoPicks: Record<string, PublicPagePhoto>;
  people: {
    count: number;
    members: PublicPagePerson[];
  };
}

/** The list of published pages, which the sitemap is built from. */
export const PUBLISHED_PAGES_CACHE_KEY = 'public-pages:published';

/**
 * Cache keys under which a project's public page may be stored. The page is
 * addressable by slug and by uid and each spelling is its own entry, so
 * anything that changes what the page shows must drop both.
 */
export function publicPageCacheKeys(uid: string, slug: string | null): string[] {
  const keys = [`public-page:${uid}`];
  if (slug && slug !== uid) keys.push(`public-page:${slug}`);
  return keys;
}

/** Names a record carries when nobody knew the species. */
const UNIDENTIFIED = new Set(['', 'unknown', 'unidentified']);

/**
 * Puts all trees without a known species in one last row with no name, so
 * "Unknown" is neither listed nor counted as a species of its own. The order
 * of the named rows is kept.
 */
export function splitUnidentified<T extends PublicPageSpecies>(
  rows: T[],
): { identified: T[]; unidentified: PublicPageSpecies | null } {
  const named = (row: T) =>
    [row.scientificName, row.commonName].some((name) => !UNIDENTIFIED.has((name ?? '').trim().toLowerCase()));
  const identified = rows.filter(named);
  const trees = rows.filter((row) => !named(row)).reduce((sum, row) => sum + row.trees, 0);
  return {
    identified,
    unidentified: trees
      ? {
          uid: null,
          scientificName: null,
          commonName: null,
          trees,
          isNative: null,
          isEndangered: null,
          pollinatorFriendly: null,
          conservationStatus: null,
          image: null,
        }
      : null,
  };
}

/**
 * Reads the stored settings off a project's metadata, filling anything missing
 * with the safe default. Unknown theme or geoDetail values fall back rather
 * than throwing: a bad value in jsonb must never 500 a public page.
 */
export function resolvePublicPageSettings(metadata: unknown): PublicPageSettings {
  const stored = (metadata as { publicPage?: Partial<PublicPageSettings> } | null)?.publicPage;
  if (!stored || typeof stored !== 'object') {
    return { ...DEFAULT_PUBLIC_PAGE_SETTINGS };
  }

  const theme = PUBLIC_PAGE_THEMES.includes(stored.theme as PublicPageTheme)
    ? (stored.theme as PublicPageTheme)
    : DEFAULT_PUBLIC_PAGE_SETTINGS.theme;

  return {
    enabled: stored.enabled === true,
    theme,
    // Only site-level geometry is implemented. The field keeps its union type
    // for the day fuzzed or exact points are built, but a stored value can
    // never widen what is published: whatever is stored, the page gets 'site'.
    geoDetail: 'site',
    showContributorNames: stored.showContributorNames === true,
    layouts: sanitizePublicPageLayouts(stored.layouts),
    coverImage: isPublicPageImage(stored.coverImage) ? stored.coverImage : null,
  };
}

/**
 * Cleans a stored arrangement rather than trusting it.
 *
 * Everything here is defensive and nothing throws. A layout is jsonb that an
 * older client wrote, so it can name a block this build no longer has, repeat
 * a key, or carry text that has since grown past its limit. A public page must
 * render in all of those cases, so unknown blocks are dropped, repeated keys
 * are made unique, and text is trimmed to length. A layout left with no
 * blocks at all is discarded, which falls the theme back to its default list:
 * a blank page is never the right answer to bad data.
 *
 * Columns are one level deep. A root-only block (opening, footer, another
 * columns block) inside a column is dropped. Keys are unique across the whole
 * page, children included, and `PUBLIC_PAGE_MAX_BLOCKS` counts children too.
 * **Mirrored** by `resolveLayout` / `cleanContent` in the web's `layout.ts`.
 */
export function sanitizePublicPageBlocks(value: unknown): PublicPageBlock[] {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  let count = 0;

  const cleanOne = (raw: unknown, nested: boolean): PublicPageBlock | null => {
    if (count >= PUBLIC_PAGE_MAX_BLOCKS) return null;
    if (!raw || typeof raw !== 'object') return null;

    const entry = raw as Partial<PublicPageBlock>;
    if (!PUBLIC_PAGE_BLOCK_IDS.includes(entry.id as PublicPageBlockId)) return null;
    const id = entry.id as PublicPageBlockId;
    if (nested && PUBLIC_PAGE_ROOT_ONLY_BLOCK_IDS.includes(id)) return null;

    let key = typeof entry.key === 'string' ? entry.key.slice(0, PUBLIC_PAGE_BLOCK_KEY_MAX) : '';
    if (!key || seen.has(key)) key = `${id}-${count}`;
    if (seen.has(key)) return null;
    seen.add(key);
    count += 1;

    const block: PublicPageBlock = { id, key };

    if (typeof entry.variant === 'string' && entry.variant) {
      block.variant = entry.variant.slice(0, PUBLIC_PAGE_BLOCK_VARIANT_MAX);
    }
    // A column has no surface of its own: it sits on its section's.
    if (!nested && PUBLIC_PAGE_SURFACES.includes(entry.surface as PublicPageSurface)) {
      block.surface = entry.surface as PublicPageSurface;
    }

    const content = sanitizePublicPageBlockContent(entry.content);
    if (content) block.content = content;

    const style = sanitizePublicPageBlockStyle(entry.style);
    if (style) block.style = style;

    if (id === 'columns') {
      const parts = (content?.ratio ?? '1-1').split('-').length;
      const stored = Array.isArray(entry.columns) ? entry.columns : [];
      block.columns = Array.from({ length: Math.min(parts, PUBLIC_PAGE_MAX_COLUMNS) }, (_, index) => {
        const list = Array.isArray(stored[index]) ? stored[index] : [];
        return list
          .map((child) => cleanOne(child, true))
          .filter((child): child is PublicPageBlock => child !== null);
      });
    }

    return block;
  };

  return value
    .map((raw) => cleanOne(raw, false))
    .filter((block): block is PublicPageBlock => block !== null);
}

/** Every block on a page, columns' children included, in reading order. */
export function flattenPublicPageBlocks(blocks: PublicPageBlock[]): PublicPageBlock[] {
  return blocks.flatMap((block) => [block, ...(block.columns ?? []).flat()]);
}

const trimmed = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

function clampInt(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.round(Math.min(max, Math.max(min, value)));
}

function oneOf<T extends string>(value: unknown, options: readonly T[]): T | undefined {
  return options.includes(value as T) ? (value as T) : undefined;
}

/** Drops keys whose value is undefined or an empty string. Null when nothing is left. */
function compact<T extends object>(value: T): T | null {
  const entries = Object.entries(value).filter(([, entry]) => entry !== undefined && entry !== '');
  return entries.length ? (Object.fromEntries(entries) as T) : null;
}

/**
 * A block's content, cleaned field by field: strings trimmed and capped,
 * numbers clamped, enums checked, images held to the uploaded-filename rule,
 * links kept only when they pass `safePublicPageHref`. A half-typed link is
 * dropped here rather than refused at the DTO, so one bad address never
 * blocks saving the rest of a layout.
 */
export function sanitizePublicPageBlockContent(value: unknown): PublicPageBlockContent | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;

  const photos = sanitizePhotoPicks(raw.photos);
  const items = sanitizeContentItems(raw.items);
  const email = trimmed(raw.email, PUBLIC_PAGE_EMAIL_MAX);
  const phone = trimmed(raw.phone, PUBLIC_PAGE_PHONE_MAX);
  const url = trimmed(raw.url, PUBLIC_PAGE_URL_MAX);

  return compact<PublicPageBlockContent>({
    heading: trimmed(raw.heading, PUBLIC_PAGE_TEXT_HEADING_MAX),
    body: trimmed(raw.body, PUBLIC_PAGE_TEXT_BODY_MAX),
    // An image value that is not a server-made filename is dropped, never
    // kept: see `PUBLIC_PAGE_IMAGE_FILENAME` for why.
    image: isPublicPageImage(raw.image) ? raw.image : undefined,
    caption: trimmed(raw.caption, PUBLIC_PAGE_IMAGE_CAPTION_MAX),
    alt: trimmed(raw.alt, PUBLIC_PAGE_IMAGE_ALT_MAX),
    photos: photos.length ? photos : undefined,
    label: trimmed(raw.label, PUBLIC_PAGE_LABEL_MAX),
    url: safePublicPageHref(url) ? url : undefined,
    cite: trimmed(raw.cite, PUBLIC_PAGE_CITE_MAX),
    metric: oneOf(raw.metric, PUBLIC_PAGE_STAT_METRICS),
    value: trimmed(raw.value, PUBLIC_PAGE_STAT_VALUE_MAX),
    hint: trimmed(raw.hint, PUBLIC_PAGE_SHORT_MAX),
    level: clampInt(raw.level, 1, 3),
    size: clampInt(raw.size, 0, 400),
    email: PUBLIC_PAGE_EMAIL.test(email) ? email : undefined,
    phone: PUBLIC_PAGE_PHONE.test(phone) ? phone : undefined,
    ratio: oneOf(raw.ratio, PUBLIC_PAGE_COLUMN_RATIOS),
    gap: clampInt(raw.gap, 0, 120),
    valign: oneOf(raw.valign, PUBLIC_PAGE_VALIGNS),
    items: items.length ? items : undefined,
  });
}

/** List entries, cleaned: at most `PUBLIC_PAGE_ITEMS_MAX`, unique keys, same field rules. */
export function sanitizeContentItems(value: unknown): PublicPageContentItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const items: PublicPageContentItem[] = [];
  for (const raw of value) {
    if (items.length >= PUBLIC_PAGE_ITEMS_MAX) break;
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as Partial<PublicPageContentItem>;
    let key = trimmed(entry.key, PUBLIC_PAGE_ITEM_KEY_MAX);
    if (!key || seen.has(key)) key = `item-${items.length}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const url = trimmed(entry.url, PUBLIC_PAGE_URL_MAX);
    const item = compact<PublicPageContentItem>({
      key,
      title: trimmed(entry.title, PUBLIC_PAGE_TEXT_HEADING_MAX),
      body: trimmed(entry.body, PUBLIC_PAGE_TEXT_BODY_MAX),
      image: isPublicPageImage(entry.image) ? entry.image : undefined,
      url: safePublicPageHref(url) ? url : undefined,
    });
    // An entry with nothing but its key carries nothing to show.
    if (item && Object.keys(item).length > 1) items.push(item);
  }
  return items;
}

/**
 * A block's style, cleaned: hex colours only, numbers clamped, enums checked,
 * the background image held to the uploaded-filename rule. Defaults are not
 * stored, so an untouched block and a reset one compare equal. **Mirrored**
 * as `sanitizeBlockStyle` in the web's `style.ts`.
 */
export function sanitizePublicPageBlockStyle(value: unknown): PublicPageBlockStyle | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const hex = (entry: unknown) =>
    typeof entry === 'string' && PUBLIC_PAGE_HEX_COLOR.test(entry) ? entry : undefined;
  const L = PUBLIC_PAGE_STYLE_LIMITS;

  const backgroundImage = isPublicPageImage(raw.backgroundImage) ? raw.backgroundImage : undefined;
  const scale = clampInt(raw.scale, L.scaleMin, L.scaleMax);
  const width = oneOf(raw.width, PUBLIC_PAGE_STYLE_WIDTHS);
  const shadow = oneOf(raw.shadow, PUBLIC_PAGE_STYLE_SHADOWS);

  return compact<PublicPageBlockStyle>({
    background: hex(raw.background),
    text: hex(raw.text),
    accent: hex(raw.accent),
    backgroundImage,
    overlay: backgroundImage ? clampInt(raw.overlay, 0, L.overlay) : undefined,
    boxed: raw.boxed === true ? true : undefined,
    width: width === 'normal' ? undefined : width,
    align: oneOf(raw.align, PUBLIC_PAGE_STYLE_ALIGNS),
    paddingTop: clampInt(raw.paddingTop, 0, L.padding),
    paddingBottom: clampInt(raw.paddingBottom, 0, L.padding),
    paddingX: clampInt(raw.paddingX, 0, L.padding),
    marginTop: clampInt(raw.marginTop, 0, L.margin),
    marginBottom: clampInt(raw.marginBottom, 0, L.margin),
    borderWidth: clampInt(raw.borderWidth, 0, L.border),
    borderColor: hex(raw.borderColor),
    radius: clampInt(raw.radius, 0, L.radius),
    shadow: shadow === 'none' ? undefined : shadow,
    scale: scale === 100 ? undefined : scale,
    hideOn: oneOf(raw.hideOn, PUBLIC_PAGE_STYLE_HIDE_ON),
    anchor:
      typeof raw.anchor === 'string' && PUBLIC_PAGE_ANCHOR.test(raw.anchor) ? raw.anchor : undefined,
  });
}

/**
 * Chosen photos, cleaned: valid picks only, no repeats, at most
 * `PUBLIC_PAGE_PHOTO_PICKS_MAX`, captions trimmed. Order is kept, because the
 * order is the choice.
 */
export function sanitizePhotoPicks(value: unknown): PublicPagePhotoPick[] {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const picks: PublicPagePhotoPick[] = [];
  for (const raw of value) {
    if (picks.length >= PUBLIC_PAGE_PHOTO_PICKS_MAX) break;
    if (!isPublicPagePhotoPick(raw)) continue;

    const key = photoPickKey(raw);
    if (seen.has(key)) continue;
    seen.add(key);

    const caption =
      typeof raw.caption === 'string' ? raw.caption.trim().slice(0, PUBLIC_PAGE_IMAGE_CAPTION_MAX) : '';
    picks.push({ folder: raw.folder, image: raw.image, ...(caption ? { caption } : {}) });
  }
  return picks;
}

export function sanitizePublicPageLayouts(value: unknown): PublicPageLayouts {
  if (!value || typeof value !== 'object') return {};

  const layouts: PublicPageLayouts = {};
  for (const theme of PUBLIC_PAGE_THEMES) {
    const blocks = sanitizePublicPageBlocks((value as Record<string, unknown>)[theme]);
    if (blocks.length) layouts[theme] = blocks;
  }
  return layouts;
}
