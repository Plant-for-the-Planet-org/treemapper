import type { CSSProperties } from 'react'
import { cdnUrl } from '@/lib/cdn'
import { isPublicPageImage } from './types'
import type { PublicPageBlockStyle } from './types'

/**
 * Per-block styling: how a stored style becomes CSS.
 *
 * Styling is "full control" for the person arranging the page, but every value
 * is still checked here. Colours must be hex, numbers are clamped, and enums
 * fall back to nothing. A stored style is data a stranger may have edited, and
 * it ends up inline on a public page, so it must never become free CSS.
 *
 * The block itself never reads its style. A wrapper overrides the `--pp-*`
 * tokens the block already styles itself from, which is why one colour picker
 * restyles a table, a stat and a button alike without any block learning
 * about it.
 */

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const ANCHOR = /^[a-z0-9][a-z0-9-]{0,39}$/

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value)
}

function clamp(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.round(Math.min(max, Math.max(min, value)))
}

function oneOf<T extends string>(value: unknown, options: readonly T[]): T | undefined {
  return options.includes(value as T) ? (value as T) : undefined
}

export const STYLE_LIMITS = {
  padding: 240,
  margin: 240,
  border: 12,
  radius: 64,
  scaleMin: 75,
  scaleMax: 150,
  overlay: 90,
} as const

/** Width of the content box per `width` setting. `normal` is the theme's own. */
export const WIDTH_PX: Record<NonNullable<PublicPageBlockStyle['width']>, string> = {
  narrow: '760px',
  normal: '1176px',
  wide: '1440px',
  full: '100%',
}

/** Only the keys that hold a valid value. Returns null when nothing is left. */
export function sanitizeBlockStyle(value: unknown): PublicPageBlockStyle | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>

  const style: PublicPageBlockStyle = {
    background: isHexColor(raw.background) ? raw.background : undefined,
    text: isHexColor(raw.text) ? raw.text : undefined,
    accent: isHexColor(raw.accent) ? raw.accent : undefined,
    backgroundImage: isPublicPageImage(raw.backgroundImage) ? raw.backgroundImage : undefined,
    overlay: clamp(raw.overlay, 0, STYLE_LIMITS.overlay),
    boxed: raw.boxed === true ? true : undefined,
    width: oneOf(raw.width, ['narrow', 'normal', 'wide', 'full'] as const),
    align: oneOf(raw.align, ['left', 'center', 'right'] as const),
    paddingTop: clamp(raw.paddingTop, 0, STYLE_LIMITS.padding),
    paddingBottom: clamp(raw.paddingBottom, 0, STYLE_LIMITS.padding),
    paddingX: clamp(raw.paddingX, 0, STYLE_LIMITS.padding),
    marginTop: clamp(raw.marginTop, 0, STYLE_LIMITS.margin),
    marginBottom: clamp(raw.marginBottom, 0, STYLE_LIMITS.margin),
    borderWidth: clamp(raw.borderWidth, 0, STYLE_LIMITS.border),
    borderColor: isHexColor(raw.borderColor) ? raw.borderColor : undefined,
    radius: clamp(raw.radius, 0, STYLE_LIMITS.radius),
    shadow: oneOf(raw.shadow, ['none', 'sm', 'md', 'lg'] as const),
    scale: clamp(raw.scale, STYLE_LIMITS.scaleMin, STYLE_LIMITS.scaleMax),
    hideOn: oneOf(raw.hideOn, ['mobile', 'desktop'] as const),
    anchor: typeof raw.anchor === 'string' && ANCHOR.test(raw.anchor) ? raw.anchor : undefined,
  }

  // Defaults are not worth storing: they would make an untouched block and a
  // reset one compare unequal.
  if (style.scale === 100) style.scale = undefined
  if (style.width === 'normal') style.width = undefined
  if (style.shadow === 'none') style.shadow = undefined
  if (!style.backgroundImage) style.overlay = undefined

  const kept = Object.fromEntries(
    Object.entries(style).filter(([, entry]) => entry !== undefined),
  ) as PublicPageBlockStyle
  return Object.keys(kept).length ? kept : null
}

const SHADOWS: Record<'sm' | 'md' | 'lg', string> = {
  sm: '0 1px 3px rgba(0,0,0,0.12)',
  md: '0 6px 18px rgba(0,0,0,0.12)',
  lg: '0 18px 48px rgba(0,0,0,0.18)',
}

export interface StyleCss {
  /** Outer wrapper: spacing, colours, and the box when not `boxed`. */
  outer: CSSProperties
  /** The content box when `boxed`, otherwise null. */
  box: CSSProperties | null
  className: string
}

/**
 * Turns a cleaned style into wrapper CSS. Returns null for no style, so an
 * unstyled block renders with no extra element at all.
 *
 * `editing` keeps hidden-on-device blocks visible, because a block you cannot
 * see is a block you cannot select to un-hide.
 */
export function styleToCss(style: PublicPageBlockStyle | undefined, editing = false): StyleCss | null {
  const clean = sanitizeBlockStyle(style)
  if (!clean) return null

  const tokens: Record<string, string> = {}
  if (clean.text) {
    tokens['--pp-ink'] = clean.text
    tokens['--pp-muted'] = `color-mix(in srgb, ${clean.text} 72%, transparent)`
    tokens['--pp-line'] = `color-mix(in srgb, ${clean.text} 20%, transparent)`
    tokens.color = clean.text
  }
  if (clean.accent) {
    tokens['--pp-accent'] = clean.accent
    tokens['--pp-accent-ink'] = clean.accent
    tokens['--pp-accent-soft'] = `color-mix(in srgb, ${clean.accent} 12%, transparent)`
  }
  if (clean.width) tokens['--pp-container-max'] = WIDTH_PX[clean.width]

  const image = clean.backgroundImage ? cdnUrl('project', clean.backgroundImage) : null
  const overlay = (clean.overlay ?? 0) / 100
  const surface: CSSProperties = {
    ...(clean.background ? { backgroundColor: clean.background } : {}),
    ...(image
      ? {
          backgroundImage: `${overlay ? `linear-gradient(rgba(0,0,0,${overlay}), rgba(0,0,0,${overlay})), ` : ''}url("${encodeURI(image)}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : {}),
    ...(clean.borderWidth
      ? { border: `${clean.borderWidth}px solid ${clean.borderColor ?? 'var(--pp-line)'}` }
      : {}),
    ...(clean.radius ? { borderRadius: `${clean.radius}px`, overflow: 'hidden' } : {}),
    ...(clean.shadow && clean.shadow !== 'none' ? { boxShadow: SHADOWS[clean.shadow] } : {}),
    ...(clean.paddingTop !== undefined ? { paddingTop: `${clean.paddingTop}px` } : {}),
    ...(clean.paddingBottom !== undefined ? { paddingBottom: `${clean.paddingBottom}px` } : {}),
    ...(clean.paddingX !== undefined
      ? { paddingLeft: `${clean.paddingX}px`, paddingRight: `${clean.paddingX}px` }
      : {}),
  }

  const outer: CSSProperties = {
    ...(tokens as CSSProperties),
    ...(clean.align ? { textAlign: clean.align } : {}),
    ...(clean.marginTop ? { marginTop: `${clean.marginTop}px` } : {}),
    ...(clean.marginBottom ? { marginBottom: `${clean.marginBottom}px` } : {}),
    ...(clean.scale ? { zoom: clean.scale / 100 } : {}),
    ...(clean.boxed ? {} : surface),
  }

  const box: CSSProperties | null = clean.boxed
    ? {
        ...surface,
        maxWidth: `min(100% - 48px, ${WIDTH_PX[clean.width ?? 'normal']})`,
        marginLeft: 'auto',
        marginRight: 'auto',
      }
    : null

  const className = [
    'pp-styled',
    clean.align ? `pp-align-${clean.align}` : '',
    !editing && clean.hideOn === 'mobile' ? 'pp-hide-mobile' : '',
    !editing && clean.hideOn === 'desktop' ? 'pp-hide-desktop' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return { outer, box, className }
}
