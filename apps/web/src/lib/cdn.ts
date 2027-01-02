const CDN_BASE = `${process.env.NEXT_PUBLIC_CDN_BASE}/${process.env.NEXT_PUBLIC_MODE ?? 'development'}`

/**
 * Build a full CDN URL for a stored filename.
 * - Already-full URLs (http/https) are returned unchanged.
 * - Null / undefined / empty values return null.
 */
export function cdnUrl(folder: string, filename: string | null | undefined): string | null {
  if (!filename) return null
  if (/^https?:\/\//i.test(filename)) return filename
  return `${CDN_BASE}/${folder}/${filename}`
}

/**
 * Where an intervention's image file can live. Edit intervention uploads to
 * `intervention`, but the mobile app and the web "new intervention" upload
 * store it under `tree`, and app builds already in the field cannot change.
 * The database keeps only a bare filename, so the folders are tried in order.
 */
const INTERVENTION_IMAGE_FOLDERS = ['intervention', 'tree'] as const

/** Every address an image filename may be served from, in the order to try them. */
export function imageSources(folder: string, filename: string | null | undefined): string[] {
  const folders = folder === 'intervention' ? INTERVENTION_IMAGE_FOLDERS : [folder]
  return folders.map((name) => cdnUrl(name, filename)).filter((url): url is string => !!url)
}
