import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { fetchPublicPage } from '@/components/public-page/fetch'
import { fontClassName } from '@/components/public-page/fonts'
import { fmtCount, fmtHectares, fmtTrees, shorten } from '@/components/public-page/format'
import { resolveLayout } from '@/components/public-page/layout'
import { PublicProjectPageView } from '@/components/public-page/PublicProjectPageView'
import { siteOrigin } from '@/components/public-page/siteOrigin'
import { resolveTheme } from '@/components/public-page/themes'

/**
 * The shareable public project page.
 *
 * Sits outside every route group on purpose: no auth (the root layout's
 * `AuthInitializer` does nothing on this path),
 * no dashboard chrome, no maintenance gate. It is statically generated and
 * revalidated every five minutes - matching the backend's own cache TTL, so a
 * link that goes round a social network hits the cache rather than the
 * database, while new field data still shows within minutes. A settings save
 * additionally revalidates on demand through `/api/public-page/revalidate`.
 */
export const revalidate = 300

/**
 * No project is prerendered at build time. Which projects have a public page
 * is a runtime setting, and building a list would mean querying every project
 * on every deploy to find the handful that opted in.
 */
export const dynamicParams = true

export async function generateStaticParams() {
  return []
}

interface PageProps {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params
  const data = await fetchPublicPage(slug)

  if (!data) {
    return { title: 'Project not found', robots: { index: false, follow: false } }
  }

  const { project, totals } = data
  const description =
    shorten(project.description ?? '', 200) ||
    [
      `${fmtCount(totals.trees, 'tree', 'trees', fmtTrees(totals.trees))} recorded`,
      totals.sites > 0 ? `across ${fmtCount(totals.sites, 'site', 'sites')}` : '',
      totals.hectares > 0
        ? `and ${fmtCount(totals.hectares, 'hectare', 'hectares', fmtHectares(totals.hectares))}`
        : '',
    ]
      .filter(Boolean)
      .join(' ') + '.'

  return {
    metadataBase: new URL(siteOrigin()),
    title: `${project.name} | TreeMapper`,
    description,
    alternates: { canonical: `/p/${project.slug ?? project.uid}` },
    openGraph: {
      type: 'website',
      title: project.name,
      description,
      siteName: 'TreeMapper by Plant-for-the-Planet',
    },
    twitter: { card: 'summary_large_image', title: project.name, description },
    robots: { index: true, follow: true },
  }
}

export default async function PublicProjectPage({ params }: PageProps) {
  const { slug } = await params
  const data = await fetchPublicPage(slug)

  if (!data) notFound()

  const theme = resolveTheme(data.theme)

  // The project's saved arrangement when it has one, the theme's own list
  // when it does not. A project that never opened the editor keeps following
  // the theme, so an improvement to a theme still reaches it.
  const blocks = resolveLayout(theme, data.layout)

  return (
    <PublicProjectPageView
      data={data}
      theme={theme}
      blocks={blocks}
      fontClassName={fontClassName(theme)}
    />
  )
}
