'use client'

import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'

/**
 * Every externally hosted image on the public page renders through this one
 * component. A file that fails to load moves on to the next address in
 * `others`, and after the last one swaps to `fallback` (or disappears)
 * instead of leaving the browser's broken-image glyph on a page whose whole
 * job is looking credible; whatever sits behind it - a tile's placeholder
 * colour, the hero's dark wash, an initials chip - carries the space instead.
 */
export function BlockImage({
  src,
  others = [],
  alt,
  className,
  style,
  loading,
  fallback = null,
}: {
  src: string
  /** More addresses the same file may have, tried in order. */
  others?: string[]
  alt: string
  className?: string
  style?: CSSProperties
  loading?: 'lazy' | 'eager'
  fallback?: ReactNode
}) {
  const [failed, setFailed] = useState<string[]>([])
  const element = useRef<HTMLImageElement>(null)
  const current = [src, ...others].find((url) => !failed.includes(url))

  // The page arrives as finished HTML, so an image can fail before this code
  // runs, and then no error event comes any more.
  useEffect(() => {
    const image = element.current
    if (current && image?.complete && image.naturalWidth === 0) {
      setFailed((list) => [...list, current])
    }
  }, [current])

  if (!current) return <>{fallback}</>

  return (
    // eslint-disable-next-line @next/next/no-img-element -- CDN host is not in the Next image allowlist
    <img
      ref={element}
      src={current}
      alt={alt}
      loading={loading}
      className={className}
      style={style}
      onError={() => setFailed((list) => [...list, current])}
    />
  )
}
