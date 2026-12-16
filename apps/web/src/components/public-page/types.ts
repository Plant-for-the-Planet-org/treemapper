/**
 * Web-side mirror of the server contract in
 * `apps/server/src/public-page/public-page.types.ts`.
 *
 * Kept as a separate declaration rather than imported, because `apps/web` does
 * not depend on `apps/server`. If you change one, change the other.
 */

export const PUBLIC_PAGE_THEMES = ['report', 'story', 'full', 'academy'] as const
export type PublicPageTheme = (typeof PUBLIC_PAGE_THEMES)[number]

export type PublicPageGeoDetail = 'site' | 'fuzzed' | 'exact'

/**
 * Every block a page can be built from, in the order the editor offers them.
 *
 * This list is the contract, so it lives here rather than in `themes.ts`:
 * the server validates a saved arrangement against the same names.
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
  // Layout and free content. Added for the flexible editor; see the note on
  // `PublicPageBlock.columns` about what the server keeps today.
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
] as const
export type PublicPageBlockId = (typeof PUBLIC_PAGE_BLOCK_IDS)[number]

export type PublicPageSurface = 'base' | 'detail'

/** Counts every block, including the ones inside columns. */
export const PUBLIC_PAGE_MAX_BLOCKS = 80
export const PUBLIC_PAGE_TEXT_HEADING_MAX = 120
export const PUBLIC_PAGE_TEXT_BODY_MAX = 2000
export const PUBLIC_PAGE_IMAGE_CAPTION_MAX = 200
export const PUBLIC_PAGE_IMAGE_ALT_MAX = 200

/**
 * The only image value a public page stores: a bare filename exactly as the
 * presign upload returns it, in the `project` folder. Never a URL, because
 * `cdnUrl` passes URLs through unchanged. The server enforces the same rule;
 * this copy lets the client refuse early and render defensively.
 */
export const PUBLIC_PAGE_IMAGE_FILENAME = /^\d{10,16}-[a-z0-9]{1,12}\.(jpg|jpeg|png|gif|webp)$/

export function isPublicPageImage(value: unknown): value is string {
  return typeof value === 'string' && PUBLIC_PAGE_IMAGE_FILENAME.test(value)
}

/** Most photos a project can choose for the "From the field" block. */
export const PUBLIC_PAGE_PHOTO_PICKS_MAX = 12

/** Where a photo lives in storage. `project` is an upload made for the page. */
export const PUBLIC_PAGE_PHOTO_FOLDERS = ['tree', 'intervention', 'site', 'project'] as const
export type PublicPagePhotoFolder = (typeof PUBLIC_PAGE_PHOTO_FOLDERS)[number]

/** A field photo's stored filename: a bare name, never a URL or a path. */
export const PUBLIC_PAGE_FIELD_PHOTO_FILENAME =
  /^[A-Za-z0-9][A-Za-z0-9._-]{0,200}\.(jpg|jpeg|png|gif|webp)$/i

/** One photo chosen for the photos block. `caption` replaces the automatic one. */
export interface PublicPagePhotoPick {
  folder: PublicPagePhotoFolder
  image: string
  caption?: string
}

export function isPublicPagePhotoPick(value: unknown): value is PublicPagePhotoPick {
  if (!value || typeof value !== 'object') return false
  const pick = value as Partial<PublicPagePhotoPick>
  if (!PUBLIC_PAGE_PHOTO_FOLDERS.includes(pick.folder as PublicPagePhotoFolder)) return false
  return pick.folder === 'project'
    ? isPublicPageImage(pick.image)
    : typeof pick.image === 'string' && PUBLIC_PAGE_FIELD_PHOTO_FILENAME.test(pick.image)
}

/** Lookup key for a pick in `PublicProjectPage.photoPicks`. Same shape as the server's. */
export function photoPickKey(pick: { folder: string; image: string }): string {
  return `${pick.folder}/${pick.image}`
}

export const PUBLIC_PAGE_LABEL_MAX = 60
export const PUBLIC_PAGE_URL_MAX = 500
export const PUBLIC_PAGE_SHORT_MAX = 160
/** Most entries in a list block (gallery, questions, logos). */
export const PUBLIC_PAGE_ITEMS_MAX = 20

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
] as const
export type PublicPageStatMetric = (typeof PUBLIC_PAGE_STAT_METRICS)[number]

/**
 * How a columns block splits its width. The number of parts is the number of
 * columns, so the ratio is the only place the count is stored.
 */
export const PUBLIC_PAGE_COLUMN_RATIOS = [
  '1-1',
  '2-1',
  '1-2',
  '1-1-1',
  '2-1-1',
  '1-2-1',
  '1-1-2',
  '1-1-1-1',
] as const
export type PublicPageColumnRatio = (typeof PUBLIC_PAGE_COLUMN_RATIOS)[number]

/** One entry in a list block: a gallery photo, a question, a partner logo. */
export interface PublicPageContentItem {
  key: string
  /** Question, logo name, or photo caption. */
  title?: string
  /** Answer text. */
  body?: string
  /** Uploaded filename, same rule as `image`. */
  image?: string
  url?: string
}

/**
 * What a person supplies for a block. All plain text, rendered as text nodes.
 * `body` on the rich text, image-and-text and contact blocks may carry a tiny
 * markdown subset (bold, italic, links, lists) that `RichText` turns into
 * React nodes, never into HTML.
 */
export interface PublicPageBlockContent {
  heading?: string
  body?: string
  image?: string
  caption?: string
  alt?: string
  /** The photos block's chosen photos, in order. Absent means pick automatically. */
  photos?: PublicPagePhotoPick[]
  /** Button text. */
  label?: string
  /** Link or video address. Checked by `safeHref` / `videoEmbedUrl` on render. */
  url?: string
  /** Who said a quote. */
  cite?: string
  metric?: PublicPageStatMetric
  /** A custom figure, typed as shown ("12,000", "85%"). */
  value?: string
  hint?: string
  /** Heading level (1 to 3) or spacer height in px. */
  level?: number
  size?: number
  email?: string
  phone?: string
  /** Columns block only. */
  ratio?: PublicPageColumnRatio
  gap?: number
  valign?: 'start' | 'center' | 'end'
  items?: PublicPageContentItem[]
}

/**
 * Visual overrides a person sets on one block. Every value is checked and
 * clamped by `sanitizeBlockStyle` (style.ts) before it reaches the page, so a
 * stored value can never become free CSS.
 */
export interface PublicPageBlockStyle {
  background?: string
  text?: string
  accent?: string
  /** Uploaded filename, same rule as `image`. */
  backgroundImage?: string
  /** Darkening over a background image, 0 to 90 (%). */
  overlay?: number
  /** Background, border and corners on the content box instead of the full width. */
  boxed?: boolean
  width?: 'narrow' | 'normal' | 'wide' | 'full'
  align?: 'left' | 'center' | 'right'
  paddingTop?: number
  paddingBottom?: number
  paddingX?: number
  marginTop?: number
  marginBottom?: number
  borderWidth?: number
  borderColor?: string
  radius?: number
  shadow?: 'none' | 'sm' | 'md' | 'lg'
  /** Zoom on the block, 75 to 150 (%). */
  scale?: number
  hideOn?: 'mobile' | 'desktop'
  /** Lets a button link to this block as `#anchor`. */
  anchor?: string
}

/** One block in a saved arrangement. `key` identifies the instance, not the kind. */
export interface PublicPageBlock {
  id: PublicPageBlockId
  key: string
  variant?: string
  surface?: PublicPageSurface
  content?: PublicPageBlockContent
  style?: PublicPageBlockStyle
  /**
   * The columns block's children, one list per column. One level deep only: a
   * column never holds another columns block.
   *
   * The server applies the same rule (`sanitizePublicPageBlocks`).
   */
  columns?: PublicPageBlock[][]
}

/** A link a person typed, made safe: http(s), mailto, tel, or an in-page `#anchor`. */
export function safeHref(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim()
  if (!v || v.length > PUBLIC_PAGE_URL_MAX) return null
  if (/^#[A-Za-z0-9_-]{1,60}$/.test(v)) return v
  if (/^mailto:[^\s<>"']+@[^\s<>"']+$/i.test(v)) return v
  if (/^tel:\+?[0-9 ()-]{3,30}$/i.test(v)) return v
  try {
    const url = new URL(v)
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.toString()
  } catch {
    // Not a URL. Fall through.
  }
  return null
}

/** True for links that leave the page, which open in a new tab. */
export function isExternalHref(href: string): boolean {
  return /^https?:/i.test(href)
}

/**
 * A YouTube or Vimeo address turned into its privacy-friendly embed URL.
 * Only the id is taken from what was typed; the host is always ours to pick,
 * so a stored value cannot frame an arbitrary site.
 */
export function videoEmbedUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return null
  }
  const host = url.hostname.replace(/^www\.|^m\./, '')
  const youtubeId = /^[A-Za-z0-9_-]{11}$/
  if (host === 'youtu.be') {
    const id = url.pathname.slice(1)
    return youtubeId.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const fromQuery = url.searchParams.get('v')
    const fromPath = url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1]
    const id = fromQuery ?? fromPath ?? ''
    return youtubeId.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = url.pathname.match(/(\d{6,12})/)?.[1]
    return id ? `https://player.vimeo.com/video/${id}?dnt=1` : null
  }
  return null
}

export type PublicPageLayouts = Partial<Record<PublicPageTheme, PublicPageBlock[]>>

export interface PublicPageTotals {
  trees: number
  hectares: number
  sites: number
  species: number
  /** Species rows with sourced biodiversity data. Zero means do not print the two below. */
  speciesAssessed: number
  nativeSpecies: number
  threatenedSpecies: number
  monitoringPlots: number
  contributors: number
  interventions: number
}

export interface PublicPageVerification {
  total: number
  withLocation: number
  withPhoto: number
  capturedOnSite: number
}

export interface PublicPageSiteMonitoring {
  uid: string
  name: string
  trees: number
  remeasured: number
  alive: number
  lastCheckedAt: string | null
}

export interface PublicPageMonitoring {
  remeasured: number
  alive: number
  lastCheckedAt: string | null
  perSite: PublicPageSiteMonitoring[]
}

export interface PublicPageSpecies {
  uid: string | null
  scientificName: string | null
  commonName: string | null
  trees: number
  isNative: boolean | null
  isEndangered: boolean | null
  pollinatorFriendly: boolean | null
  conservationStatus: string | null
  image: string | null
}

export interface PublicPageWorkItem {
  type: string
  trees: number
  records: number
}

export interface PublicPageInterventionMix {
  planting: PublicPageWorkItem[]
  other: PublicPageWorkItem[]
}

export interface PublicPageTimelinePoint {
  period: string
  year: number
  quarter: number
  trees: number
}

export interface PublicPagePhoto {
  image: string
  folder: PublicPagePhotoFolder
  caption: string | null
  takenAt: string | null
}

export interface PublicPagePerson {
  initials: string
  name: string | null
  image: string | null
}

export interface PublicPageProject {
  uid: string
  slug: string | null
  name: string
  description: string | null
  purpose: string | null
  ecosystem: string | null
  country: string | null
  website: string | null
  image: string | null
  target: number | null
  startedAt: string | null
}

export interface PublicPageOrganization {
  name: string
  image: string | null
  primaryColor: string | null
  secondaryColor: string | null
  website: string | null
}

export interface PublicPageSiteFeature {
  type: 'Feature'
  properties: { uid: string; name: string; hectares: number | null }
  geometry: unknown
}

export interface PublicProjectPage {
  theme: PublicPageTheme
  geoDetail: PublicPageGeoDetail
  /**
   * Preview only. `theme` is whichever theme the preview was opened in; this
   * is the one the project actually chose, and whether its page is live.
   */
  preview?: { savedTheme: PublicPageTheme; enabled: boolean }
  /** The project's saved arrangement for this theme, or null for the theme default. */
  layout: PublicPageBlock[] | null
  snapshotAt: string
  project: PublicPageProject
  organization: PublicPageOrganization
  totals: PublicPageTotals
  verification: PublicPageVerification
  monitoring: PublicPageMonitoring
  species: PublicPageSpecies[]
  work: PublicPageInterventionMix
  timeline: PublicPageTimelinePoint[]
  sites: { type: 'FeatureCollection'; features: PublicPageSiteFeature[] }
  photos: PublicPagePhoto[]
  /**
   * The photos block's chosen photos that the server checked, keyed by
   * `photoPickKey`. A pick missing from here is not shown.
   */
  photoPicks: Record<string, PublicPagePhoto>
  people: { count: number; members: PublicPagePerson[] }
}
