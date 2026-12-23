import type { CSSProperties } from 'react'
import { cdnUrl } from '@/lib/cdn'
import { BlockImage } from '../BlockImage'
import { PhotoTile, Section } from '../primitives'
import { RichText } from '../RichText'
import { isPublicPageImage, videoEmbedUrl } from '../types'
import { ButtonLink } from './ContentBlocks'
import type { BlockProps } from './types'

/**
 * Media the project supplies: a video, a gallery of its own uploads, and an
 * image next to text.
 *
 * Every image is an uploaded filename checked with `isPublicPageImage` before
 * it is turned into a URL, the same rule as the image block, because
 * `cdnUrl` passes any full URL through untouched. Videos only ever frame
 * YouTube (no-cookie host) or Vimeo: `videoEmbedUrl` takes the id from what
 * was typed and builds the address itself.
 */

export function VideoBlock({ spec }: BlockProps) {
  const src = videoEmbedUrl(spec.content?.url)
  if (!src) return null
  const caption = spec.content?.caption?.trim()
  const wide = spec.variant === 'wide'

  return (
    <Section>
      <figure className={wide ? 'm-0' : 'mx-auto m-0 max-w-[880px]'}>
        <div
          className="relative aspect-video overflow-hidden"
          style={{ borderRadius: 'var(--pp-radius)', background: 'var(--pp-placeholder)' }}
        >
          <iframe
            src={src}
            title={caption || 'Video'}
            loading="lazy"
            allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 h-full w-full border-0"
          />
        </div>
        {caption ? (
          <figcaption className="mt-3 text-sm" style={{ color: 'var(--pp-muted)' }}>
            {caption}
          </figcaption>
        ) : null}
      </figure>
    </Section>
  )
}

export function GalleryBlock({ spec }: BlockProps) {
  const items = (spec.content?.items ?? []).filter((item) => isPublicPageImage(item.image))
  if (!items.length) return null
  const variant = spec.variant ?? 'grid'
  const heading = spec.content?.heading?.trim()

  const title = heading ? (
    <h2 className="pp-display m-0 mb-6" style={{ fontSize: 'var(--pp-h2-size)', fontWeight: 400 }}>
      {heading}
    </h2>
  ) : null

  if (variant === 'strip') {
    return (
      <Section>
        {title}
        <div className="flex snap-x gap-4 overflow-x-auto pb-2">
          {items.map((item) => (
            <PhotoTile
              key={item.key}
              image={item.image}
              folder="project"
              caption={item.title}
              height={280}
              className="w-[320px] shrink-0 snap-start"
            />
          ))}
        </div>
      </Section>
    )
  }

  return (
    <Section>
      {title}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items.map((item, index) => (
          <PhotoTile
            key={item.key}
            image={item.image}
            folder="project"
            caption={item.title}
            height={variant === 'mosaic' && index === 0 ? 'auto' : 220}
            className={
              variant === 'mosaic' && index === 0 ? 'col-span-2 row-span-2 min-h-[220px]' : ''
            }
          />
        ))}
      </div>
    </Section>
  )
}

export function ImageTextBlock({ spec }: BlockProps) {
  const content = spec.content ?? {}
  const heading = content.heading?.trim()
  const body = content.body?.trim()
  const image = isPublicPageImage(content.image) ? cdnUrl('project', content.image) : null
  const alt = content.alt?.trim() || heading || ''
  if (!heading && !body && !image) return null
  const variant = spec.variant ?? 'left'

  const words = (
    <div className="min-w-0">
      {heading ? (
        <h2 className="pp-display m-0" style={{ fontSize: 'var(--pp-h2-size)', fontWeight: 400 }}>
          {heading}
        </h2>
      ) : null}
      {body ? (
        <RichText
          value={body}
          className={`${heading ? 'mt-4' : ''} text-base leading-[1.65]`}
        />
      ) : null}
      {content.label && content.url ? (
        <div className="pp-flex-align mt-6 flex">
          <ButtonLink label={content.label} url={content.url} />
        </div>
      ) : null}
    </div>
  )

  if (variant === 'over') {
    return (
      <Section>
        <div
          className="relative flex min-h-[420px] items-end overflow-hidden p-8 sm:p-12"
          style={{ borderRadius: 'var(--pp-radius-lg)', background: 'var(--pp-inverse-bg)' }}
        >
          {image ? (
            <BlockImage
              src={image}
              alt={alt}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : null}
          <div
            className="absolute inset-0"
            style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.65), rgba(0,0,0,0.1))' }}
          />
          <div
            className="relative max-w-[60ch]"
            style={
              {
                color: '#ffffff',
                '--pp-muted': 'rgba(255,255,255,0.85)',
                '--pp-accent-ink': '#ffffff',
              } as CSSProperties
            }
          >
            {words}
          </div>
        </div>
      </Section>
    )
  }

  return (
    <Section>
      <div className="grid items-center gap-8 md:grid-cols-2 md:gap-12">
        <div className={variant === 'right' ? 'md:order-2' : ''}>
          <div
            className="overflow-hidden"
            style={{ borderRadius: 'var(--pp-radius)', background: 'var(--pp-placeholder)' }}
          >
            {image ? (
              <BlockImage
                src={image}
                alt={alt}
                loading="lazy"
                className="block aspect-[4/3] h-auto w-full object-cover"
              />
            ) : (
              <div className="aspect-[4/3]" />
            )}
          </div>
        </div>
        {words}
      </div>
    </Section>
  )
}
