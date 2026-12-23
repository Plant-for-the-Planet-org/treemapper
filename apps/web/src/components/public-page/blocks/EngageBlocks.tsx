import { Plus } from 'lucide-react'
import { cdnUrl } from '@/lib/cdn'
import { BlockImage } from '../BlockImage'
import { Section } from '../primitives'
import { RichText } from '../RichText'
import { isExternalHref, isPublicPageImage, safeHref } from '../types'
import { ButtonLink } from './ContentBlocks'
import type { BlockProps } from './types'

/**
 * Blocks that ask the reader to do something: read the answers, meet the
 * partners, get in touch. Same safety rules as the other free blocks.
 */

function Heading({ text }: { text?: string }) {
  const heading = text?.trim()
  if (!heading) return null
  return (
    <h2 className="pp-display m-0 mb-6" style={{ fontSize: 'var(--pp-h2-size)', fontWeight: 400 }}>
      {heading}
    </h2>
  )
}

export function FaqBlock({ spec }: BlockProps) {
  const items = (spec.content?.items ?? []).filter((item) => item.title?.trim())
  if (!items.length) return null
  const cards = spec.variant === 'cards'

  return (
    <Section>
      <div className="pp-measure pp-faq max-w-[820px]">
        <Heading text={spec.content?.heading} />
        <div className={cards ? 'flex flex-col gap-3' : ''}>
          {items.map((item) => (
            <details
              key={item.key}
              className={cards ? 'p-5' : 'py-4'}
              style={
                cards
                  ? { background: 'var(--pp-accent-soft)', borderRadius: 'var(--pp-radius)' }
                  : { borderBottom: '1px solid var(--pp-line)' }
              }
            >
              <summary className="flex items-center justify-between gap-4 text-left text-[1.0625rem] font-semibold">
                {item.title}
                <Plus size={18} className="pp-faq-icon shrink-0 transition-transform" aria-hidden />
              </summary>
              {item.body?.trim() ? (
                <RichText
                  value={item.body}
                  className="mt-3 text-left text-[0.9375rem] leading-[1.65]"
                />
              ) : null}
            </details>
          ))}
        </div>
      </div>
    </Section>
  )
}

export function LogosBlock({ spec }: BlockProps) {
  const items = (spec.content?.items ?? []).filter((item) => isPublicPageImage(item.image))
  if (!items.length) return null
  const muted = (spec.variant ?? 'muted') === 'muted'

  return (
    <Section>
      <Heading text={spec.content?.heading} />
      <div className="pp-flex-align flex flex-wrap items-center gap-x-10 gap-y-6">
        {items.map((item) => {
          const src = cdnUrl('project', item.image)
          if (!src) return null
          const logo = (
            <BlockImage
              src={src}
              alt={item.title?.trim() || 'Partner logo'}
              loading="lazy"
              className="h-12 w-auto max-w-[180px] object-contain transition"
              style={muted ? { filter: 'grayscale(1)', opacity: 0.75 } : undefined}
            />
          )
          const href = safeHref(item.url)
          return href ? (
            <a
              key={item.key}
              href={href}
              {...(isExternalHref(href)
                ? { target: '_blank', rel: 'noopener noreferrer nofollow' }
                : {})}
            >
              {logo}
            </a>
          ) : (
            <span key={item.key}>{logo}</span>
          )
        })}
      </div>
    </Section>
  )
}

export function ContactBlock({ spec }: BlockProps) {
  const c = spec.content ?? {}
  const email = c.email?.trim()
  const phone = c.phone?.trim()
  const mail = email ? safeHref(`mailto:${email}`) : null
  const tel = phone ? safeHref(`tel:${phone}`) : null
  if (!c.heading?.trim() && !c.body?.trim() && !mail && !tel && !safeHref(c.url)) return null

  const band = spec.variant === 'band'
  const inner = (
    <div className={band ? 'mx-auto max-w-[720px] text-center' : 'pp-measure max-w-[720px]'}>
      <Heading text={c.heading} />
      {c.body?.trim() ? (
        <RichText value={c.body} className="text-base leading-[1.65]" />
      ) : null}
      {mail || tel ? (
        <p
          className={`mb-0 mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[0.9375rem] ${band ? 'justify-center' : 'pp-flex-align'}`}
        >
          {mail ? (
            <a className="pp-link" href={mail}>
              {email}
            </a>
          ) : null}
          {tel ? (
            <a className="pp-link" href={tel}>
              {phone}
            </a>
          ) : null}
        </p>
      ) : null}
      {c.label && safeHref(c.url) ? (
        <div className={`mt-6 flex ${band ? 'justify-center' : 'pp-flex-align'}`}>
          <ButtonLink label={c.label} url={c.url} />
        </div>
      ) : null}
    </div>
  )

  if (band) {
    return (
      <section className="pp-section pp-inverse py-16">
        <Section>{inner}</Section>
      </section>
    )
  }

  return (
    <Section>
      <div
        className="p-8 sm:p-10"
        style={{ background: 'var(--pp-accent-soft)', borderRadius: 'var(--pp-radius-lg)' }}
      >
        {inner}
      </div>
    </Section>
  )
}
