import { BLOCKS } from './blocks'
import { sanitizeBlockStyle } from './style'
import type { BlockId, BlockSpec, ThemeConfig, Tone } from './themes'
import {
  PUBLIC_PAGE_COLUMN_RATIOS,
  PUBLIC_PAGE_IMAGE_ALT_MAX,
  PUBLIC_PAGE_IMAGE_CAPTION_MAX,
  PUBLIC_PAGE_ITEMS_MAX,
  PUBLIC_PAGE_LABEL_MAX,
  PUBLIC_PAGE_MAX_BLOCKS,
  PUBLIC_PAGE_PHOTO_PICKS_MAX,
  PUBLIC_PAGE_SHORT_MAX,
  PUBLIC_PAGE_STAT_METRICS,
  PUBLIC_PAGE_TEXT_BODY_MAX,
  PUBLIC_PAGE_TEXT_HEADING_MAX,
  PUBLIC_PAGE_URL_MAX,
  isPublicPageImage,
  isPublicPagePhotoPick,
  photoPickKey,
} from './types'
import type {
  PublicPageBlock,
  PublicPageBlockContent,
  PublicPageColumnRatio,
  PublicPageContentItem,
  PublicPagePhotoPick,
  PublicPageStatMetric,
} from './types'

/**
 * What a page can be built from, and how a saved arrangement becomes one.
 *
 * A theme still ships an ordered block list, and that list is still the
 * default. A project may save its own arrangement for a theme, and the
 * renderer uses it instead. The theme default is never copied into storage
 * when nothing has been changed, so a project that has not touched its layout
 * keeps following the theme as the theme improves.
 *
 * An arrangement is a shallow tree: the page is a list of blocks, and a
 * `columns` block holds one more list per column. Columns never nest, which
 * keeps the editor's drag rules and the phone layout simple. Every block in
 * the tree has a key that is unique across the whole page, because the editor
 * tracks blocks by key wherever they sit.
 *
 * Everything here is pure and runs on the server too: `/p/:slug` is a server
 * component, and resolving a layout must not need a browser.
 */

export interface BlockVariant {
  id: string
  label: string
}

export type BlockCategory = 'layout' | 'content' | 'media' | 'project' | 'data' | 'engage'

export const BLOCK_CATEGORIES: Array<{ id: BlockCategory; label: string }> = [
  { id: 'layout', label: 'Layout' },
  { id: 'content', label: 'Text and buttons' },
  { id: 'media', label: 'Media' },
  { id: 'data', label: 'Figures' },
  { id: 'engage', label: 'Reach out' },
  { id: 'project', label: 'From your project' },
]

export interface BlockDefinition {
  id: BlockId
  label: string
  /** One line, written for a project owner rather than for a developer. */
  description: string
  category: BlockCategory
  variants: BlockVariant[]
  /** Which variant a freshly added block gets, by the theme's tone. */
  defaultVariant?: Partial<Record<Tone, string>>
  /** May appear more than once on a page. Most project blocks may not. */
  repeatable?: boolean
  /** Has words, links or images the project supplies, so the editor opens its settings on add. */
  hasContent?: boolean
  /**
   * Removing it is allowed but worth a word of warning: the page reads as
   * broken without it.
   */
  essential?: boolean
  /** Only on the page itself, never inside a column. */
  rootOnly?: boolean
}

/**
 * The catalogue the editor offers.
 *
 * Every block here takes the same payload, so any of them can go on any theme.
 * That is what makes "add a block" a list rather than a special case per
 * theme: Story can show the verification band, Report can show photos.
 */
export const BLOCK_CATALOGUE: Record<BlockId, BlockDefinition> = {
  hero: {
    id: 'hero',
    label: 'Opening',
    description: 'Project name, the headline claim and where the work is.',
    category: 'project',
    essential: true,
    rootOnly: true,
    variants: [
      { id: 'cover', label: 'Cover' },
      { id: 'masthead', label: 'Masthead' },
      { id: 'goal', label: 'Goal bar' },
    ],
    defaultVariant: { formal: 'masthead', warm: 'cover', simple: 'goal' },
  },
  anchorNav: {
    id: 'anchorNav',
    label: 'Jump links',
    description: 'A sticky bar linking to the map, photos, detail, species and data.',
    category: 'project',
    rootOnly: true,
    variants: [],
  },
  numbers: {
    id: 'numbers',
    label: 'Headline numbers',
    description: 'Trees, hectares, sites, species, plots and contributors.',
    category: 'project',
    repeatable: true,
    variants: [
      { id: 'display', label: 'Large' },
      { id: 'rules', label: 'Ruled' },
      { id: 'cards', label: 'Cards' },
    ],
    defaultVariant: { formal: 'rules', warm: 'display', simple: 'cards' },
  },
  verification: {
    id: 'verification',
    label: 'How it was checked',
    description: 'Share of trees with a GPS fix, a photo and an on-site capture.',
    category: 'project',
    variants: [{ id: 'band', label: 'Band' }],
  },
  narrative: {
    id: 'narrative',
    label: 'What we are doing',
    description: 'A short written lead, built from the project description.',
    category: 'project',
    variants: [],
  },
  map: {
    id: 'map',
    label: 'Map',
    description: 'Site boundaries. Individual tree positions are never shown.',
    category: 'project',
    variants: [
      { id: 'framed', label: 'Framed' },
      { id: 'bleed', label: 'Full bleed' },
      { id: 'rounded', label: 'Rounded' },
    ],
    defaultVariant: { formal: 'framed', warm: 'bleed', simple: 'rounded' },
  },
  photos: {
    id: 'photos',
    label: 'Field photos',
    description: 'Pictures from the field. Newest first, or choose them yourself.',
    category: 'project',
    hasContent: true,
    variants: [
      { id: 'wall', label: 'Wall of six' },
      { id: 'row', label: 'Row of three' },
    ],
    defaultVariant: { warm: 'wall' },
  },
  species: {
    id: 'species',
    label: 'Species',
    description: 'What was planted, with native and conservation flags where sourced.',
    category: 'project',
    variants: [
      { id: 'table', label: 'Table' },
      { id: 'cards', label: 'Cards' },
    ],
    defaultVariant: { formal: 'table', warm: 'cards', simple: 'cards' },
  },
  monitoring: {
    id: 'monitoring',
    label: 'Survival',
    description: 'Remeasured trees and how many are still alive, per site.',
    category: 'project',
    variants: [{ id: 'table', label: 'Table' }],
  },
  work: {
    id: 'work',
    label: 'Kind of work',
    description: 'The mix of intervention types, including the ones that planted nothing.',
    category: 'project',
    variants: [
      { id: 'split', label: 'With timeline' },
      { id: 'mix', label: 'Mix only' },
    ],
    defaultVariant: { formal: 'split', warm: 'split', simple: 'split' },
  },
  timeline: {
    id: 'timeline',
    label: 'Timeline',
    description: 'Trees recorded per quarter, as a bar chart.',
    category: 'project',
    variants: [],
  },
  people: {
    id: 'people',
    label: 'The team',
    description: 'Who recorded the work. Names only if you turned names on.',
    category: 'project',
    variants: [
      { id: 'quote', label: 'With quote' },
      { id: 'chips', label: 'Chips' },
    ],
    defaultVariant: { simple: 'chips' },
  },
  badges: {
    id: 'badges',
    label: 'Badges',
    description: 'Simple earned markers, written for a younger reader.',
    category: 'project',
    variants: [],
  },
  text: {
    id: 'text',
    label: 'Your own words',
    description: 'A heading and a few sentences. Plain text.',
    category: 'content',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'prose', label: 'Paragraph' },
      { id: 'quote', label: 'Pull quote' },
    ],
  },
  image: {
    id: 'image',
    label: 'Image',
    description: 'A photo you upload, with a caption.',
    category: 'media',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'framed', label: 'Framed' },
      { id: 'wide', label: 'Full width' },
    ],
  },
  detailSeam: {
    id: 'detailSeam',
    label: 'Section break',
    description: 'The line between the story half of the page and the evidence half.',
    category: 'project',
    rootOnly: true,
    variants: [],
  },
  data: {
    id: 'data',
    label: 'Download the data',
    description: 'Links to the site boundaries and the whole page as JSON.',
    category: 'project',
    variants: [{ id: 'rule', label: 'Ruled' }],
  },
  share: {
    id: 'share',
    label: 'Share',
    description: 'Buttons to pass the page on.',
    category: 'engage',
    variants: [
      { id: 'wide', label: 'Wide' },
      { id: 'inverse', label: 'Dark' },
      { id: 'card', label: 'Card' },
    ],
    defaultVariant: { warm: 'inverse', simple: 'card' },
  },
  footer: {
    id: 'footer',
    label: 'Footer',
    description: 'Snapshot date, project website and the privacy link.',
    category: 'project',
    essential: true,
    rootOnly: true,
    variants: [
      { id: 'quiet', label: 'Quiet' },
      { id: 'inverse', label: 'Dark' },
    ],
    defaultVariant: { warm: 'inverse' },
  },

  columns: {
    id: 'columns',
    label: 'Columns',
    description: 'Put blocks side by side. On phones they stack.',
    category: 'layout',
    repeatable: true,
    hasContent: true,
    rootOnly: true,
    variants: [],
  },
  spacer: {
    id: 'spacer',
    label: 'Spacer',
    description: 'Empty space, as tall as you like.',
    category: 'layout',
    repeatable: true,
    variants: [],
  },
  divider: {
    id: 'divider',
    label: 'Divider',
    description: 'A line between two parts of the page.',
    category: 'layout',
    repeatable: true,
    variants: [
      { id: 'line', label: 'Line' },
      { id: 'dots', label: 'Dots' },
      { id: 'leaf', label: 'Leaf' },
    ],
  },
  heading: {
    id: 'heading',
    label: 'Heading',
    description: 'A title for the part of the page below it.',
    category: 'content',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'display', label: 'Large' },
      { id: 'section', label: 'Section title' },
      { id: 'kicker', label: 'Small label' },
    ],
  },
  richText: {
    id: 'richText',
    label: 'Rich text',
    description: 'Paragraphs with bold, italic, links and lists.',
    category: 'content',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'normal', label: 'Normal' },
      { id: 'large', label: 'Large lead' },
      { id: 'two', label: 'Two columns' },
    ],
  },
  button: {
    id: 'button',
    label: 'Button',
    description: 'A link styled as a button, for example to donate.',
    category: 'content',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'solid', label: 'Solid' },
      { id: 'outline', label: 'Outline' },
      { id: 'link', label: 'Text link' },
    ],
  },
  quote: {
    id: 'quote',
    label: 'Quote',
    description: 'Words from someone, with their name.',
    category: 'content',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'large', label: 'Large' },
      { id: 'card', label: 'Card' },
      { id: 'bar', label: 'Side bar' },
    ],
  },
  video: {
    id: 'video',
    label: 'Video',
    description: 'A YouTube or Vimeo video.',
    category: 'media',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'framed', label: 'Framed' },
      { id: 'wide', label: 'Full width' },
    ],
  },
  gallery: {
    id: 'gallery',
    label: 'Gallery',
    description: 'Your own photos in a grid.',
    category: 'media',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'grid', label: 'Grid' },
      { id: 'mosaic', label: 'Mosaic' },
      { id: 'strip', label: 'Scrolling strip' },
    ],
  },
  imageText: {
    id: 'imageText',
    label: 'Image and text',
    description: 'A photo next to a heading, some words and a button.',
    category: 'media',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'left', label: 'Image left' },
      { id: 'right', label: 'Image right' },
      { id: 'over', label: 'Text over image' },
    ],
  },
  stat: {
    id: 'stat',
    label: 'Single figure',
    description: 'One project number, like trees or hectares.',
    category: 'data',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'card', label: 'Card' },
      { id: 'display', label: 'Large' },
      { id: 'rules', label: 'Ruled' },
    ],
  },
  customStat: {
    id: 'customStat',
    label: 'Your own figure',
    description: 'A number and label you type yourself.',
    category: 'data',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'card', label: 'Card' },
      { id: 'display', label: 'Large' },
      { id: 'rules', label: 'Ruled' },
    ],
  },
  faq: {
    id: 'faq',
    label: 'Questions and answers',
    description: 'Questions people ask, each opening to its answer.',
    category: 'engage',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'list', label: 'List' },
      { id: 'cards', label: 'Cards' },
    ],
  },
  logos: {
    id: 'logos',
    label: 'Partner logos',
    description: 'A row of logos, each with an optional link.',
    category: 'engage',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'muted', label: 'Grey' },
      { id: 'color', label: 'Colour' },
    ],
  },
  contact: {
    id: 'contact',
    label: 'Contact or donate',
    description: 'A short ask with an email, a phone number and a button.',
    category: 'engage',
    repeatable: true,
    hasContent: true,
    variants: [
      { id: 'card', label: 'Card' },
      { id: 'band', label: 'Band' },
    ],
  },
}

/** The catalogue in offer order. */
export const CATALOGUE_LIST: BlockDefinition[] = Object.values(BLOCK_CATALOGUE)

export const ROOT_CONTAINER = 'root'

/** Id of one column, as the editor's drop targets name it. */
export function columnContainerId(sectionKey: string, column: number): string {
  return `${sectionKey}::${column}`
}

function parseContainer(container: string): { sectionKey: string; column: number } | null {
  if (container === ROOT_CONTAINER) return null
  const at = container.lastIndexOf('::')
  if (at === -1) return null
  return { sectionKey: container.slice(0, at), column: Number(container.slice(at + 2)) }
}

export function ratioParts(ratio: PublicPageColumnRatio | undefined): number[] {
  return (ratio ?? '1-1').split('-').map(Number)
}

/* -------------------------------------------------------------------------- */
/* Cleaning                                                                   */
/* -------------------------------------------------------------------------- */

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''

/**
 * While editing, text is kept as typed (trailing spaces and all), or the
 * cursor jumps as someone types. Trimming happens only on the way to storage.
 */
const draftText = (value: unknown, max: number) =>
  typeof value === 'string' ? value.slice(0, max) : ''

function num(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.round(Math.min(max, Math.max(min, value)))
}

function cleanItems(value: unknown, read: (value: unknown, max: number) => string) {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const items: PublicPageContentItem[] = []
  for (const raw of value) {
    if (items.length >= PUBLIC_PAGE_ITEMS_MAX) break
    if (!raw || typeof raw !== 'object') continue
    const entry = raw as Partial<PublicPageContentItem>
    let key = read(entry.key, 40)
    if (!key || seen.has(key)) key = `item-${items.length}`
    seen.add(key)
    const item: PublicPageContentItem = { key }
    const title = read(entry.title, PUBLIC_PAGE_TEXT_HEADING_MAX)
    const body = read(entry.body, PUBLIC_PAGE_TEXT_BODY_MAX)
    const url = read(entry.url, PUBLIC_PAGE_URL_MAX)
    if (title) item.title = title
    if (body) item.body = body
    if (isPublicPageImage(entry.image)) item.image = entry.image
    if (url) item.url = url
    items.push(item)
  }
  return items
}

/**
 * Content, cleaned field by field: strings capped, numbers clamped, enums
 * checked, images held to the uploaded-filename rule. `draft` keeps text as
 * typed for the editor; storage trims it. Links are kept as typed and only
 * checked on render (`safeHref`), so a half-typed address is not lost.
 */
export function cleanContent(
  content: unknown,
  { draft = false }: { draft?: boolean } = {},
): PublicPageBlockContent | null {
  if (!content || typeof content !== 'object') return null
  const raw = content as Record<string, unknown>
  const read = draft ? draftText : text
  const photos = cleanPhotoPicks(raw.photos)
  const items = cleanItems(raw.items, read)
  const ratio = PUBLIC_PAGE_COLUMN_RATIOS.includes(raw.ratio as PublicPageColumnRatio)
    ? (raw.ratio as PublicPageColumnRatio)
    : undefined
  const metric = PUBLIC_PAGE_STAT_METRICS.includes(raw.metric as PublicPageStatMetric)
    ? (raw.metric as PublicPageStatMetric)
    : undefined
  const valign = ['start', 'center', 'end'].includes(raw.valign as string)
    ? (raw.valign as PublicPageBlockContent['valign'])
    : undefined

  const kept: PublicPageBlockContent = {
    heading: read(raw.heading, PUBLIC_PAGE_TEXT_HEADING_MAX) || undefined,
    body: read(raw.body, PUBLIC_PAGE_TEXT_BODY_MAX) || undefined,
    image: isPublicPageImage(raw.image) ? raw.image : undefined,
    caption: read(raw.caption, PUBLIC_PAGE_IMAGE_CAPTION_MAX) || undefined,
    alt: read(raw.alt, PUBLIC_PAGE_IMAGE_ALT_MAX) || undefined,
    photos: photos.length ? photos : undefined,
    label: read(raw.label, PUBLIC_PAGE_LABEL_MAX) || undefined,
    url: read(raw.url, PUBLIC_PAGE_URL_MAX) || undefined,
    cite: read(raw.cite, PUBLIC_PAGE_TEXT_HEADING_MAX) || undefined,
    metric,
    value: read(raw.value, 24) || undefined,
    hint: read(raw.hint, PUBLIC_PAGE_SHORT_MAX) || undefined,
    level: num(raw.level, 1, 3),
    size: num(raw.size, 0, 400),
    email: read(raw.email, PUBLIC_PAGE_LABEL_MAX * 2) || undefined,
    phone: read(raw.phone, 40) || undefined,
    ratio,
    gap: num(raw.gap, 0, 120),
    valign,
    // An empty list is kept while drafting so a list block that has had
    // every entry removed still shows its "add one" state.
    items: items.length || (draft && Array.isArray(raw.items)) ? items : undefined,
  }

  const entries = Object.entries(kept).filter(([, entry]) => entry !== undefined)
  return entries.length ? (Object.fromEntries(entries) as PublicPageBlockContent) : null
}

/**
 * Chosen photos as they are saved: valid picks only, no repeats, at most
 * `PUBLIC_PAGE_PHOTO_PICKS_MAX`, captions trimmed and dropped when empty.
 * The same rules as the server's `sanitizePhotoPicks`, so what the editor
 * saves is what comes back.
 */
export function cleanPhotoPicks(value: unknown): PublicPagePhotoPick[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const picks: PublicPagePhotoPick[] = []
  for (const raw of value) {
    if (picks.length >= PUBLIC_PAGE_PHOTO_PICKS_MAX) break
    if (!isPublicPagePhotoPick(raw)) continue
    const key = photoPickKey(raw)
    if (seen.has(key)) continue
    seen.add(key)
    const caption = raw.caption?.trim()
    picks.push({ folder: raw.folder, image: raw.image, ...(caption ? { caption } : {}) })
  }
  return picks
}

/* -------------------------------------------------------------------------- */
/* Resolve and store                                                          */
/* -------------------------------------------------------------------------- */

/**
 * A theme's own list, with a key on every entry.
 *
 * Keys matter from here on: the editor tracks a block by key while it moves,
 * and a theme only sets one where it places the same block twice.
 */
export function defaultLayout(theme: ThemeConfig): BlockSpec[] {
  return theme.blocks.map((spec, index) => ({
    ...spec,
    key: spec.key ?? `${spec.id}-${index}`,
  }))
}

/**
 * What to render: the project's saved arrangement, or the theme's own list.
 *
 * Defensive in the same way the server's sanitiser is, and for the same
 * reason. A stored layout can name a block that no longer exists, and a
 * public page must still render, so unknown ids are dropped rather than
 * crashing the renderer. An arrangement left with nothing in it falls back to
 * the theme, because a blank page is never the right answer.
 */
export function resolveLayout(
  theme: ThemeConfig,
  stored: PublicPageBlock[] | null | undefined,
): BlockSpec[] {
  if (!stored || !stored.length) return defaultLayout(theme)

  const seen = new Set<string>()
  let count = 0

  const resolveOne = (entry: PublicPageBlock, nested: boolean): BlockSpec | null => {
    if (count >= PUBLIC_PAGE_MAX_BLOCKS) return null
    if (!entry || typeof entry !== 'object' || !(entry.id in BLOCKS)) return null
    if (nested && BLOCK_CATALOGUE[entry.id].rootOnly) return null

    const key =
      typeof entry.key === 'string' && entry.key && !seen.has(entry.key)
        ? entry.key
        : `${entry.id}-${count}`
    if (seen.has(key)) return null
    seen.add(key)
    count += 1

    const content = cleanContent(entry.content)
    const style = sanitizeBlockStyle(entry.style)
    const spec: BlockSpec = {
      id: entry.id,
      key,
      ...(typeof entry.variant === 'string' && entry.variant ? { variant: entry.variant } : {}),
      ...(!nested && entry.surface ? { surface: entry.surface } : {}),
      ...(content ? { content } : {}),
      ...(style ? { style } : {}),
    }

    if (entry.id === 'columns') {
      const parts = ratioParts(content?.ratio).length
      const stored = Array.isArray(entry.columns) ? entry.columns : []
      spec.columns = Array.from({ length: parts }, (_, index) => {
        const list = Array.isArray(stored[index]) ? stored[index] : []
        return list
          .map((child) => resolveOne(child, true))
          .filter((child): child is BlockSpec => child !== null)
      })
    }

    return spec
  }

  const blocks = stored
    .map((entry) => resolveOne(entry, false))
    .filter((spec): spec is BlockSpec => spec !== null)

  return blocks.length ? blocks : defaultLayout(theme)
}

/** The arrangement as the API stores it. Keys are always written out. */
export function toStoredLayout(blocks: BlockSpec[]): PublicPageBlock[] {
  return blocks.map((spec, index) => {
    const content = cleanContent(spec.content)
    const style = sanitizeBlockStyle(spec.style)
    return {
      id: spec.id,
      key: spec.key ?? `${spec.id}-${index}`,
      ...(spec.variant ? { variant: spec.variant } : {}),
      ...(spec.surface ? { surface: spec.surface } : {}),
      ...(content ? { content } : {}),
      ...(style ? { style } : {}),
      ...(spec.columns ? { columns: spec.columns.map((column) => toStoredLayout(column)) } : {}),
    }
  })
}

/** True when the arrangement is the theme's own, so nothing needs storing. */
export function matchesDefault(theme: ThemeConfig, blocks: BlockSpec[]): boolean {
  return (
    JSON.stringify(toStoredLayout(defaultLayout(theme))) === JSON.stringify(toStoredLayout(blocks))
  )
}

export function defaultVariantFor(id: BlockId, tone: Tone): string | undefined {
  const definition = BLOCK_CATALOGUE[id]
  return definition.defaultVariant?.[tone] ?? definition.variants[0]?.id
}

/* -------------------------------------------------------------------------- */
/* Tree helpers                                                               */
/* -------------------------------------------------------------------------- */

/** Every block on the page, columns' children included, in reading order. */
export function flattenBlocks(blocks: BlockSpec[]): BlockSpec[] {
  const all: BlockSpec[] = []
  for (const spec of blocks) {
    all.push(spec)
    for (const column of spec.columns ?? []) all.push(...column)
  }
  return all
}

export function findBlock(blocks: BlockSpec[], key: string): BlockSpec | null {
  return flattenBlocks(blocks).find((spec) => spec.key === key) ?? null
}

/** Which list a block sits in, and where. */
export function locateBlock(
  blocks: BlockSpec[],
  key: string,
): { container: string; index: number; length: number } | null {
  const rootIndex = blocks.findIndex((spec) => spec.key === key)
  if (rootIndex !== -1) return { container: ROOT_CONTAINER, index: rootIndex, length: blocks.length }
  for (const spec of blocks) {
    const columns = spec.columns ?? []
    for (let column = 0; column < columns.length; column += 1) {
      const index = columns[column].findIndex((child) => child.key === key)
      if (index !== -1) {
        return {
          container: columnContainerId(spec.key as string, column),
          index,
          length: columns[column].length,
        }
      }
    }
  }
  return null
}

export function getContainer(blocks: BlockSpec[], container: string): BlockSpec[] | null {
  const parsed = parseContainer(container)
  if (!parsed) return blocks
  const section = blocks.find((spec) => spec.key === parsed.sectionKey)
  return section?.columns?.[parsed.column] ?? null
}

function setContainer(blocks: BlockSpec[], container: string, list: BlockSpec[]): BlockSpec[] {
  const parsed = parseContainer(container)
  if (!parsed) return list
  return blocks.map((spec) => {
    if (spec.key !== parsed.sectionKey || !spec.columns) return spec
    const columns = spec.columns.map((column, index) => (index === parsed.column ? list : column))
    return { ...spec, columns }
  })
}

export function removeBlock(blocks: BlockSpec[], key: string): BlockSpec[] {
  return blocks
    .filter((spec) => spec.key !== key)
    .map((spec) =>
      spec.columns
        ? { ...spec, columns: spec.columns.map((column) => column.filter((c) => c.key !== key)) }
        : spec,
    )
}

/** Puts a block into a list at `index`. Refuses a root-only block inside a column. */
export function insertBlock(
  blocks: BlockSpec[],
  container: string,
  index: number,
  spec: BlockSpec,
): BlockSpec[] {
  if (container !== ROOT_CONTAINER && BLOCK_CATALOGUE[spec.id].rootOnly) return blocks
  const list = getContainer(blocks, container)
  if (!list) return blocks
  const at = Math.max(0, Math.min(index, list.length))
  const placed: BlockSpec =
    container === ROOT_CONTAINER ? spec : { ...spec, surface: undefined }
  return setContainer(blocks, container, [...list.slice(0, at), placed, ...list.slice(at)])
}

/**
 * Moves a block to another place, in the same list or another one. `index`
 * is where it should sit in the target list as seen before the move.
 */
export function moveBlockTo(
  blocks: BlockSpec[],
  key: string,
  container: string,
  index: number,
): BlockSpec[] {
  const spec = findBlock(blocks, key)
  const from = locateBlock(blocks, key)
  if (!spec || !from) return blocks
  if (container !== ROOT_CONTAINER && BLOCK_CATALOGUE[spec.id].rootOnly) return blocks
  // A columns block cannot be dropped into one of its own columns.
  if (parseContainer(container)?.sectionKey === key) return blocks

  const sameList = from.container === container
  const target = sameList && from.index < index ? index - 1 : index
  if (sameList && target === from.index) return blocks
  return insertBlock(removeBlock(blocks, key), container, target, spec)
}

/** Moves one block by `offset` places in its own list. Out of range is a no-op. */
export function moveBlock(blocks: BlockSpec[], key: string, offset: number): BlockSpec[] {
  const from = locateBlock(blocks, key)
  if (!from) return blocks
  const to = from.index + offset
  if (to < 0 || to >= from.length) return blocks
  return moveBlockTo(blocks, key, from.container, offset > 0 ? to + 1 : to)
}

export function updateBlock(
  blocks: BlockSpec[],
  key: string,
  changes: Partial<BlockSpec>,
): BlockSpec[] {
  const apply = (spec: BlockSpec): BlockSpec => {
    if (spec.key === key) return { ...spec, ...changes }
    if (!spec.columns) return spec
    return { ...spec, columns: spec.columns.map((column) => column.map(apply)) }
  }
  return blocks.map(apply)
}

/**
 * Changes how many columns a columns block has. Blocks in a column that goes
 * away move into the last one that stays, so nothing is lost by trying a
 * different split.
 */
export function setColumnRatio(spec: BlockSpec, ratio: PublicPageColumnRatio): BlockSpec {
  const count = ratioParts(ratio).length
  const current = spec.columns ?? []
  const columns = Array.from({ length: count }, (_, index) => current[index] ?? [])
  if (current.length > count) {
    columns[count - 1] = [...columns[count - 1], ...current.slice(count).flat()]
  }
  return { ...spec, content: { ...spec.content, ratio }, columns }
}

/** A key nothing else on the page is using. */
function nextKey(blocks: BlockSpec[], id: BlockId, taken: Set<string> = new Set()): string {
  const used = new Set([...flattenBlocks(blocks).map((block) => block.key), ...taken])
  let n = 1
  while (used.has(`${id}-${n}`)) n += 1
  return `${id}-${n}`
}

let itemCounter = 0
/** Key for one entry in a list block. Only unique within its block. */
export function newItemKey(): string {
  itemCounter += 1
  return `i${Date.now().toString(36)}${itemCounter}`
}

/** What a freshly added block holds, so it shows something before it is edited. */
export function starterContent(id: BlockId): Pick<BlockSpec, 'content' | 'columns'> {
  switch (id) {
    case 'text':
      return { content: { heading: '', body: '' } }
    case 'image':
      return { content: {} }
    case 'columns':
      return { content: { ratio: '1-1' }, columns: [[], []] }
    case 'heading':
      return { content: { heading: 'A new heading', level: 2 } }
    case 'richText':
      return {
        content: {
          body: 'Write a few lines about this part of the project. You can use **bold**, *italic*, links and lists.',
        },
      }
    case 'button':
      return { content: { label: 'Learn more' } }
    case 'quote':
      return { content: { body: 'Words worth remembering go here.', cite: '' } }
    case 'spacer':
      return { content: { size: 48 } }
    case 'video':
      return { content: {} }
    case 'gallery':
      return { content: { items: [] } }
    case 'imageText':
      return {
        content: { heading: 'A heading', body: 'A few lines that go with the image.' },
      }
    case 'stat':
      return { content: { metric: 'trees' } }
    case 'customStat':
      return { content: { value: '100%', label: 'Your label' } }
    case 'faq':
      return {
        content: {
          heading: 'Questions',
          items: [{ key: newItemKey(), title: 'A question people ask', body: 'The answer.' }],
        },
      }
    case 'logos':
      return { content: { heading: 'Our partners', items: [] } }
    case 'contact':
      return {
        content: { heading: 'Get in touch', body: 'Tell people how they can help or reach you.' },
      }
    default:
      return {}
  }
}

/**
 * Why a block would show nothing to a visitor, or null when it is fine. The
 * editor puts this on the block so an empty frame is never a mystery.
 */
export function emptyReason(spec: BlockSpec): string | null {
  const c = spec.content ?? {}
  switch (spec.id) {
    case 'text':
      return c.heading?.trim() || c.body?.trim() ? null : 'No words yet. Open settings to write some.'
    case 'image':
      return isPublicPageImage(c.image) ? null : 'No image yet. Open settings to upload one.'
    case 'heading':
      return c.heading?.trim() ? null : 'No heading text yet.'
    case 'richText':
      return c.body?.trim() ? null : 'No text yet.'
    case 'button':
      return c.label?.trim() && c.url?.trim() ? null : 'A button needs a label and a link.'
    case 'quote':
      return c.body?.trim() ? null : 'No quote yet.'
    case 'video':
      return c.url?.trim() ? null : 'Paste a YouTube or Vimeo link in settings.'
    case 'gallery':
      return c.items?.some((item) => isPublicPageImage(item.image))
        ? null
        : 'No photos yet. Open settings to upload some.'
    case 'logos':
      return c.items?.some((item) => isPublicPageImage(item.image))
        ? null
        : 'No logos yet. Open settings to upload some.'
    case 'faq':
      return c.items?.some((item) => item.title?.trim()) ? null : 'No questions yet.'
    case 'customStat':
      return c.value?.trim() ? null : 'No figure yet.'
    default:
      return null
  }
}

/**
 * Where a new block should go when no place was picked: right after the
 * selected block if there is one, otherwise at the end above the footer,
 * because a block added below the footer is never what anyone meant.
 */
export function defaultInsertPoint(
  blocks: BlockSpec[],
  id: BlockId,
  afterKey: string | null,
): { container: string; index: number } {
  if (afterKey) {
    const at = locateBlock(blocks, afterKey)
    if (at) {
      if (at.container !== ROOT_CONTAINER && BLOCK_CATALOGUE[id].rootOnly) {
        const section = parseContainer(at.container)?.sectionKey as string
        return { container: ROOT_CONTAINER, index: blocks.findIndex((b) => b.key === section) + 1 }
      }
      return { container: at.container, index: at.index + 1 }
    }
  }
  const footerAt = blocks.findIndex((block) => block.id === 'footer')
  return { container: ROOT_CONTAINER, index: footerAt === -1 ? blocks.length : footerAt }
}

/**
 * Adds a new block. On the page it inherits the surface of the block above
 * it, so adding to the Full theme's evidence half keeps it on that ground
 * rather than splitting the band in two. Returns the new block's key too.
 */
export function addBlock(
  blocks: BlockSpec[],
  id: BlockId,
  theme: ThemeConfig,
  target: { container: string; index: number },
): { blocks: BlockSpec[]; key: string } {
  const key = nextKey(blocks, id)
  const variant = defaultVariantFor(id, theme.tone)
  const list = getContainer(blocks, target.container) ?? []
  const before = list[target.index - 1]
  const spec: BlockSpec = {
    id,
    key,
    ...(variant ? { variant } : {}),
    ...(before?.surface ? { surface: before.surface } : {}),
    ...starterContent(id),
  }
  return { blocks: insertBlock(blocks, target.container, target.index, spec), key }
}

/** A copy of a block (and its columns' children) with fresh keys, placed after it. */
export function duplicateBlock(
  blocks: BlockSpec[],
  key: string,
): { blocks: BlockSpec[]; key: string | null } {
  const spec = findBlock(blocks, key)
  const at = locateBlock(blocks, key)
  if (!spec || !at) return { blocks, key: null }
  if (!BLOCK_CATALOGUE[spec.id].repeatable) return { blocks, key: null }

  const taken = new Set<string>()
  const fresh = (source: BlockSpec): BlockSpec => {
    const copyKey = nextKey(blocks, source.id, taken)
    taken.add(copyKey)
    return {
      ...structuredCloneSafe(source),
      key: copyKey,
      ...(source.columns ? { columns: source.columns.map((column) => column.map(fresh)) } : {}),
    }
  }
  const copy = fresh(spec)
  return { blocks: insertBlock(blocks, at.container, at.index + 1, copy), key: copy.key as string }
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** Blocks already on the page that cannot be added again. */
export function usedOnceIds(blocks: BlockSpec[]): Set<BlockId> {
  const used = new Set<BlockId>()
  for (const block of flattenBlocks(blocks)) {
    if (!BLOCK_CATALOGUE[block.id]?.repeatable) used.add(block.id)
  }
  return used
}
