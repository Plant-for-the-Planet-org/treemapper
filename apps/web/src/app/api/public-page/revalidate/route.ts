import { revalidatePath, revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'
import { PUBLISHED_PAGES_TAG, publicPageTag } from '@/components/public-page/fetch'

/**
 * On-demand revalidation for a public project page.
 *
 * The /p pages are statically regenerated on a timer, which is right for field
 * data but wrong for the enable switch: without this, a page someone just
 * turned on (or off) keeps serving its cached answer until the timer fires.
 * The settings screen calls this after every successful save so the public URL
 * reflects the change immediately.
 *
 * Deliberately unauthenticated: all it can do is ask Next to rebuild a /p
 * page and its embed widgets, which the backend's own public-page cache absorbs. It cannot read
 * anything, and it only accepts strings shaped like a project slug or uid, so
 * it cannot be pointed at any other path.
 */
// Slugs go up to the column's 255 characters, and a few older ones are one or
// two characters long or hold capitals.
const SLUG_OR_UID = /^(?:[A-Za-z0-9-]{1,255}|proj_[A-Za-z0-9]{1,60})$/

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const slugs = [
    (body as { slug?: unknown })?.slug,
    (body as { uid?: unknown })?.uid,
  ].filter((value): value is string => typeof value === 'string' && SLUG_OR_UID.test(value))

  if (!slugs.length) {
    return NextResponse.json({ error: 'Provide a project slug or uid' }, { status: 400 })
  }

  for (const slug of slugs) {
    // The page resolves by slug and by uid, and each spelling is its own cache
    // entry, so the caller sends both and all the routes under each are purged.
    revalidatePath(`/p/${slug}`)
    revalidatePath(`/p/${slug}/data.json`)
    revalidatePath(`/p/${slug}/sites.geojson`)
    revalidatePath(`/p/${slug}/opengraph-image`)
    // The embed widgets live under any combination of blocks, so they cannot be
    // listed as paths. The tag covers them; without it a page that was switched
    // off stayed readable inside other people's websites.
    revalidateTag(publicPageTag(slug), { expire: 0 })
  }

  // A page that was just switched on or off joins or leaves the sitemap.
  revalidateTag(PUBLISHED_PAGES_TAG, { expire: 0 })

  return NextResponse.json({ revalidated: slugs })
}
