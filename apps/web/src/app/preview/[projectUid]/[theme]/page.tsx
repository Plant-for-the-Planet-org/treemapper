'use client'

import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { Loader2, Lock } from 'lucide-react'
import { getPublicPagePreview } from '@shared-core/fetchApi/api.fetch'
import { useAccessToken } from '@/hooks/useAccessToken'
import { LoadFailed } from '@/component/LoadFailed'
import { LayoutEditor } from '@/components/public-page/editor/LayoutEditor'
import { fontClassName } from '@/components/public-page/fonts'
import { resolveTheme } from '@/components/public-page/themes'
import { PUBLIC_PAGE_THEMES } from '@/components/public-page/types'
import type { PublicProjectPage } from '@/components/public-page/types'

/**
 * Preview a project's public page in any of the four themes.
 *
 * **Protected.** This route exists outside the public `/p/` namespace for one
 * reason: it is the only way to look at a page that is not published, so it
 * must not be served by the open endpoint. It is rendered on the client so
 * the bearer token in the auth store can be sent, and the data comes from
 * `GET /api/projects/:id/public-page/preview`, which is owner or admin only.
 * Everything below is presentation; the server decides who may see it.
 *
 * It takes a project **uid**, not a slug, because the permission guard
 * resolves membership by uid.
 *
 * This is also where a page is arranged. `LayoutEditor` turns the same
 * rendered preview into an editor, so blocks are moved on the page itself
 * rather than in a list of names somewhere else.
 */
export default function PublicPagePreview({
  params,
}: {
  params: Promise<{ projectUid: string; theme: string }>
}) {
  const { projectUid, theme: requested } = use(params)
  // The auth store rather than `useToken()`: that context is provided by the
  // dashboard layout, and this route sits outside it so the page can render
  // without the dashboard chrome.
  const { accessToken, tokenLoading } = useAccessToken()

  const [data, setData] = useState<PublicProjectPage | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'denied' | 'missing' | 'error'>('loading')

  const [attempt, setAttempt] = useState(0)

  const validTheme = PUBLIC_PAGE_THEMES.includes(requested as (typeof PUBLIC_PAGE_THEMES)[number])

  useEffect(() => {
    if (!validTheme) {
      setState('missing')
      return
    }
    if (!accessToken) return

    let active = true
    const load = async () => {
      setState('loading')
      try {
        const result = await getPublicPagePreview(accessToken, projectUid, requested)
        if (!active) return
        if (result?.statusCode === 403) setState('denied')
        else if (result?.statusCode === 404) setState('missing')
        else if (result?.statusCode !== 200 || !result?.data) setState('error')
        else {
          setData(result.data)
          setState('ready')
        }
      } catch {
        if (active) setState('error')
      }
    }
    load()
    return () => {
      active = false
    }
  }, [accessToken, projectUid, requested, validTheme, attempt])

  if (!accessToken && !tokenLoading) {
    return (
      <Panel
        title="Sign in to preview"
        body="This preview is only available to the project's owners and admins."
      />
    )
  }

  if (state === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <Loader2 size={20} className="animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (state === 'denied') {
    return <Panel title="You cannot preview this project" body="Only an owner or admin of this project can see its Impact Page before it is published." />
  }

  if (state === 'missing') {
    return <Panel title="Not found" body="That project or theme does not exist." />
  }

  if (state === 'error' || !data) {
    return <LoadFailed title="Could not load the preview" onRetry={() => setAttempt((n) => n + 1)} className="min-h-screen bg-white" />
  }

  const theme = resolveTheme(requested)

  return (
    <LayoutEditor
      // Remounted per theme, so an arrangement in progress can never be
      // carried over onto a theme it was not made for.
      key={theme.id}
      data={data}
      theme={theme}
      projectUid={projectUid}
      accessToken={accessToken as string}
      fontClassName={fontClassName(theme)}
    />
  )
}

function Panel({ title, body }: { title: string; body: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-6 py-24 text-[#15201b]">
      <div className="max-w-[46ch] text-center">
        <Lock size={28} className="mx-auto text-[#14532d]" />
        <h1 className="mt-6 mb-0 text-2xl font-semibold">{title}</h1>
        <p className="mt-3 mb-0 text-[0.9375rem] text-[#55645b]">{body}</p>
        <Link
          href="/"
          className="mt-8 inline-flex min-h-[44px] items-center px-5 py-3 text-sm font-medium text-white no-underline"
          style={{ background: '#14532d' }}
        >
          Back to the dashboard
        </Link>
      </div>
    </main>
  )
}
