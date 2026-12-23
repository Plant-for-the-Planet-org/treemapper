import type { MetadataRoute } from 'next'
import { fetchPublishedPages } from '@/components/public-page/fetch'
import { siteOrigin } from '@/components/public-page/siteOrigin'
import { isIndexedHost } from '@/lib/searchIndexing'

/**
 * Every page a search engine should know about: the front page and each
 * published Impact Page. Nothing on the site links to the Impact Pages, so
 * without this list a crawler would never find them.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!(await isIndexedHost())) return []

  const origin = siteOrigin()
  const slugs = await fetchPublishedPages()
  return [
    { url: `${origin}/` },
    ...slugs.map((slug) => ({ url: `${origin}/p/${encodeURIComponent(slug)}` })),
  ]
}
