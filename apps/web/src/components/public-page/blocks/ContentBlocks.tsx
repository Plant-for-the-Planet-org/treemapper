import type { CSSProperties, ReactNode } from 'react'
import { Kicker, Section, TreeMark } from '../primitives'
import { RichText } from '../RichText'
import { isExternalHref, safeHref } from '../types'
import type { BlockProps } from './types'

/**
 * Free content blocks: heading, rich text, button, quote, divider, spacer.
 *
 * Same rules as the original text block. Words are rendered as text nodes
 * (or through `RichText`, which builds nodes, not HTML), links go through
 * `safeHref`, and a block with nothing in it renders nothing, so a half-made
 * block never reaches a visitor. Alignment comes from the block's style on
 * the wrapper; `pp-measure` and `pp-flex-align` are the hooks it uses.
 */

const DISPLAY: CSSProperties = {
  fontFamily: 'var(--pp-font-display)',
  fontWeight: 'var(--pp-display-weight)' as never,
  letterSpacing: 'var(--pp-display-tracking)',
}

export function HeadingBlock({ spec }: BlockProps) {
  const heading = spec.content?.heading?.trim()
  if (!heading) return null
  const level = spec.content?.level ?? 2
  const Tag = (['h1', 'h2', 'h3'] as const)[Math.min(3, Math.max(1, level)) - 1]
  const variant = spec.variant ?? 'display'

  return (
    <Section>
      {variant === 'kicker' ? (
        <Tag className="m-0">
          <Kicker>{heading}</Kicker>
        </Tag>
      ) : (
        <Tag
          className="pp-measure m-0 max-w-[30ch]"
          style={{
            ...DISPLAY,
            lineHeight: 1.1,
            fontSize:
              variant === 'section'
                ? 'var(--pp-h2-size)'
                : level === 1
                  ? 'var(--pp-hero-size)'
                  : 'calc(var(--pp-h2-size) * 1.35)',
          }}
        >
          {heading}
        </Tag>
      )}
    </Section>
  )
}

export function RichTextBlock({ spec }: BlockProps) {
  const body = spec.content?.body?.trim()
  if (!body) return null
  const variant = spec.variant ?? 'normal'

  return (
    <Section>
      <RichText
        value={body}
        className={[
          'pp-measure',
          variant === 'two' ? 'pp-rich-two max-w-none' : 'max-w-[68ch]',
          variant === 'large' ? 'text-[1.25rem] leading-[1.55]' : 'text-base leading-[1.65]',
        ].join(' ')}
      />
    </Section>
  )
}

/** A link styled as a button. Used by the button, image-and-text and contact blocks. */
export function ButtonLink({
  label,
  url,
  variant = 'solid',
}: {
  label?: string
  url?: string
  variant?: string
}) {
  const href = safeHref(url)
  const text = label?.trim()
  if (!href || !text) return null
  const external = isExternalHref(href)

  const style: CSSProperties =
    variant === 'outline'
      ? { border: '1.5px solid currentColor', borderRadius: 'var(--pp-radius-pill)' }
      : variant === 'link'
        ? { color: 'var(--pp-accent-ink)', textDecoration: 'underline', textUnderlineOffset: 4 }
        : {
            background: 'var(--pp-accent)',
            color: 'var(--pp-on-accent)',
            borderRadius: 'var(--pp-radius-pill)',
          }

  return (
    <a
      href={href}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})}
      className={
        variant === 'link'
          ? 'inline-flex items-center gap-1.5 text-[0.9375rem] font-medium'
          : 'inline-flex min-h-[44px] items-center gap-2 px-6 py-3 text-[0.9375rem] font-medium no-underline'
      }
      style={style}
    >
      {text}
      {variant === 'link' ? <span aria-hidden>→</span> : null}
    </a>
  )
}

export function ButtonBlock({ spec }: BlockProps) {
  const node = (
    <ButtonLink label={spec.content?.label} url={spec.content?.url} variant={spec.variant} />
  )
  if (!safeHref(spec.content?.url) || !spec.content?.label?.trim()) return null
  return (
    <Section>
      <div className="pp-flex-align flex flex-wrap">{node}</div>
    </Section>
  )
}

export function QuoteBlock({ spec }: BlockProps) {
  const body = spec.content?.body?.trim()
  if (!body) return null
  const cite = spec.content?.cite?.trim()
  const variant = spec.variant ?? 'large'

  const words = (
    <blockquote className="m-0">
      <p
        className="m-0 whitespace-pre-line"
        style={{
          ...DISPLAY,
          fontSize: variant === 'large' ? 'clamp(1.5rem, 3vw, 2.25rem)' : '1.375rem',
          lineHeight: 1.3,
        }}
      >
        “{body}”
      </p>
      {cite ? (
        <footer className="mt-4 text-sm font-medium" style={{ color: 'var(--pp-muted)' }}>
          {cite}
        </footer>
      ) : null}
    </blockquote>
  )

  if (variant === 'card') {
    return (
      <Section>
        <div
          className="pp-measure max-w-[760px] p-8"
          style={{ background: 'var(--pp-accent-soft)', borderRadius: 'var(--pp-radius-lg)' }}
        >
          {words}
        </div>
      </Section>
    )
  }

  if (variant === 'bar') {
    return (
      <Section>
        <div className="pp-measure max-w-[760px] pl-6" style={{ borderLeft: '4px solid var(--pp-accent)' }}>
          {words}
        </div>
      </Section>
    )
  }

  return (
    <Section>
      <div className="mx-auto max-w-[44ch] text-center">{words}</div>
    </Section>
  )
}

export function DividerBlock({ spec }: BlockProps) {
  const variant = spec.variant ?? 'line'
  let mark: ReactNode = <hr className="m-0 border-0 border-t" style={{ borderColor: 'var(--pp-line)' }} />

  if (variant === 'dots') {
    mark = (
      <div className="flex justify-center gap-3" aria-hidden>
        {[0, 1, 2].map((dot) => (
          <span key={dot} className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--pp-muted)' }} />
        ))}
      </div>
    )
  }
  if (variant === 'leaf') {
    mark = (
      <div className="flex items-center gap-4" aria-hidden style={{ color: 'var(--pp-accent)' }}>
        <span className="h-px flex-1" style={{ background: 'var(--pp-line)' }} />
        <TreeMark size={22} />
        <span className="h-px flex-1" style={{ background: 'var(--pp-line)' }} />
      </div>
    )
  }

  return (
    <Section>
      <div role="separator">{mark}</div>
    </Section>
  )
}

export function SpacerBlock({ spec }: BlockProps) {
  const size = spec.content?.size ?? 48
  return <div aria-hidden style={{ height: `${Math.max(0, Math.min(400, size))}px` }} />
}

/** Placeholder for the registry. The renderer draws columns itself. */
export function ColumnsBlock() {
  return null
}
