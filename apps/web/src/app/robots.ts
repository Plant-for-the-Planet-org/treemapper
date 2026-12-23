import type { MetadataRoute } from 'next'
import { siteOrigin } from '@/components/public-page/siteOrigin'
import { isIndexedHost } from '@/lib/searchIndexing'

export default async function robots(): Promise<MetadataRoute.Robots> {
  if (!(await isIndexedHost())) {
    return { rules: { userAgent: '*', disallow: '/' } }
  }

  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // Impact Page previews are owner-or-admin only and show pages that are
      // not published. They carry noindex headers of their own; this keeps a
      // crawler from spending requests finding that out.
      // Widgets are fragments of /p pages, which are indexed already.
      //
      // Invite links and signed-in screens are not listed on purpose: they are
      // kept out by a noindex header (next.config.ts), and a crawler that may
      // not open a page never sees its header.
      disallow: ['/preview/', '/embed/'],
    },
    sitemap: `${siteOrigin()}/sitemap.xml`,
  }
}
