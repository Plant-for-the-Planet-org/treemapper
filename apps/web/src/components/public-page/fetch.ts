import { SAMPLE_PUBLIC_PAGE } from './sample'
import type { PublicProjectPage } from './types'

/**
 * Server-side fetch for the public page.
 *
 * The browser talks to the backend through the `/api/server/*` rewrite in
 * `next.config.ts`, but this runs on the server during static generation, where
 * there is no rewrite to follow. It therefore needs a real origin, resolved the
 * same way the rewrite resolves its destination so the two cannot disagree:
 *
 *  - `NEXT_PUBLIC_BACKEND_API=true`  the hosted dev backend
 *  - otherwise                       the Nest process on this dyno
 *
 * `PUBLIC_PAGE_API_ORIGIN` overrides both, for a deployment that splits the two
 * apps.
 */
function apiOrigin(): string {
  const override = process.env.PUBLIC_PAGE_API_ORIGIN
  if (override) return override.replace(/\/$/, '')

  if (process.env.NEXT_PUBLIC_BACKEND_API === 'true') {
    return 'https://dev.treemapper.app/api/server'
  }

  return `http://127.0.0.1:${process.env.SERVER_PORT || 3001}/api`
}

/**
 * Cache tag shared by everything built from one project's payload: the page,
 * its files, its share image and every embed widget. Next refuses tags over
 * 256 characters, so a very long slug is cut.
 */
export const publicPageTag = (slugOrUid: string) => `public-page:${slugOrUid.slice(0, 200)}`

/** Cache tag of the list of published pages, which the sitemap is built from. */
export const PUBLISHED_PAGES_TAG = 'public-page-list'

/** Envelope the server wraps every response in. Success is always 200 in the body. */
interface Envelope<T> {
  statusCode: number
  message: string
  error: unknown
  data: T | null
  code: string
}

function apiHeaders(url: string): Record<string, string> {
  const headers: Record<string, string> = { accept: 'application/json' }
  // With the Cloudflare origin check on, the API refuses any request without
  // this header. A visitor's request gets it from Cloudflare; this call never
  // leaves the dyno, so it has to bring its own. Only ever sent to the API on
  // this machine.
  const originSecret = process.env.CLOUDFLARE_ORIGIN_SECRET
  if (originSecret && url.startsWith('http://127.0.0.1:')) headers['x-origin-verify'] = originSecret
  return headers
}

/** The address of every published page (`/p/<this>`). Throws when the API fails. */
export async function fetchPublishedPages(): Promise<string[]> {
  const url = `${apiOrigin()}/public-page`
  const response = await fetch(url, {
    headers: apiHeaders(url),
    next: { revalidate: 3600, tags: [PUBLISHED_PAGES_TAG] },
  })
  if (!response.ok) throw new Error(`Impact Page API answered ${response.status}`)
  const body = (await response.json()) as Envelope<string[]>
  if (body.statusCode !== 200 || !body.data) throw new Error(`Impact Page API answered ${body.statusCode}`)
  return body.data
}

/**
 * Returns the page, or null when there is nothing to publish. A project whose
 * public page is switched off answers exactly like a missing one, so the caller
 * cannot tell them apart either.
 */
export async function fetchPublicPage(
  slugOrUid: string,
  revalidateSeconds: number | false = 300,
): Promise<PublicProjectPage | null> {
  // Development fixture, double gated so it cannot reach a deployed build.
  // Lets the four themes be worked on without the Nest server, and without
  // switching a real project's page on in shared staging just to see a layout.
  if (process.env.NODE_ENV === 'development' && process.env.PUBLIC_PAGE_SAMPLE === 'true') {
    return SAMPLE_PUBLIC_PAGE
  }

  const url = `${apiOrigin()}/public-page/${encodeURIComponent(slugOrUid)}`

  const response = await fetch(url, {
    headers: apiHeaders(url),
    next:
      revalidateSeconds === false
        ? { revalidate: 0 }
        : { revalidate: revalidateSeconds, tags: [publicPageTag(slugOrUid)] },
    cache: revalidateSeconds === false ? 'no-store' : undefined,
  })

  // Only a real 404 means "no such page". Anything else (API restarting, rate
  // limit, a 500) has to throw: a not-found answer is cached for as long as a
  // good page, so one bad moment would take a live page down for 5 minutes.
  // When a rebuild throws, Next keeps serving the last good copy instead.
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`Impact Page API answered ${response.status}`)

  const body = (await response.json()) as Envelope<PublicProjectPage>
  if (body.statusCode === 404) return null
  if (body.statusCode !== 200 || !body.data) throw new Error(`Impact Page API answered ${body.statusCode}`)

  return body.data
}
