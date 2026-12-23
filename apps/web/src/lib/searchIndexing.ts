import { headers } from 'next/headers'

/**
 * The one address search engines may index. Staging and the bare Heroku address
 * run the same build, so this is decided per request and not at build time.
 * Keep it in step with the X-Robots-Tag rule in next.config.ts.
 */
const INDEXED_HOST = 'dash.treemapper.app'

export async function isIndexedHost(): Promise<boolean> {
  const host = (await headers()).get('host') ?? ''
  return host.split(':')[0].toLowerCase() === INDEXED_HOST
}
