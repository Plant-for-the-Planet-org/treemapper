/**
 * Asks Next to rebuild a project's Impact Page, its widgets and the sitemap
 * now instead of on the next timer. Call it after any change that the page
 * shows, or that takes it down.
 *
 * Fire and forget: the change itself is already saved, and the timer is the
 * fallback if this call is lost. `keepalive` lets it finish when the caller
 * leaves the page right after it, as deleting a project does.
 */
export function revalidatePublicPage(uid: string | undefined, slug?: string | null): Promise<void> {
  return fetch('/api/public-page/revalidate', {
    method: 'POST',
    keepalive: true,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: slug || undefined, uid }),
  }).then(
    () => undefined,
    () => undefined,
  )
}
