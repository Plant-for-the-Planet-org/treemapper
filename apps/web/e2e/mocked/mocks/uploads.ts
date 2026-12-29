import type { Page, Request } from '@playwright/test'
import type { ApiMock } from '../api-mock'

import { ok } from '../helpers/envelope'

// Image uploads take two steps (see "Facts every flow depends on" in
// docs/e2e-user-flows.md): `POST users/presign-url` through the API, then
// `PUT /api/upload-image?uploadUrl=...` on the app's own origin. The second is
// a Next route handler, so the API mock never sees it and, unrouted, the Next
// server would fetch `uploadUrl` itself.

/** The file name the presign mock hands out. The form sends it as `image`. */
export const UPLOADED_FILE_NAME = 'e2e-tree-image.png'

/** A made-up presigned URL. Never fetched: `mockImageUpload` answers first. */
export const UPLOAD_URL = 'https://uploads.e2e.invalid/tree/e2e-tree-image.png'

/**
 * `POST users/presign-url`. The server wraps its result one level deeper
 * (`{ success, data }` in `UsersService.generateR2Url`), so the page reads
 * `data.data.uploadUrl` and `data.data.fileName`.
 */
export function mockPresign(api: ApiMock) {
  api.post(
    'users/presign-url',
    ok({
      success: true,
      data: {
        uploadUrl: UPLOAD_URL,
        fileUrl: `https://images.e2e.invalid/tree/${UPLOADED_FILE_NAME}`,
        fileName: UPLOADED_FILE_NAME,
        expiresIn: 3600,
      },
    }),
  )
}

/**
 * `POST users/presign-url` refusing the file, as the server answers it:
 * `generateR2Url` catches its own "File type not allowed" and returns
 * `{ success: false, data: null }`, so the envelope still says 200.
 */
export function mockPresignRefused(api: ApiMock) {
  api.post('users/presign-url', ok({ success: false, data: null }))
}

/**
 * Routes `PUT /api/upload-image` on the app's origin and answers like the
 * route handler does. Returns the requests it saw, so a test can check one
 * was made and which `uploadUrl` it carried. With `status`, it answers the
 * handler's failure reply instead (502 when storage refuses the file).
 */
export async function mockImageUpload(
  page: Page,
  baseURL: string,
  { status }: { status?: number } = {},
) {
  const calls: Request[] = []
  const origin = new URL(baseURL).origin
  await page.route(`${origin}/api/upload-image**`, route => {
    calls.push(route.request())
    if (status) {
      return route.fulfill({
        status,
        json: { success: false, error: 'Upload failed' },
      })
    }
    return route.fulfill({
      json: {
        success: true,
        message: 'File uploaded successfully',
        status: 200,
      },
    })
  })
  return calls
}

/** A 1x1 PNG, small enough to keep inline. */
export const TINY_PNG = {
  name: 'tree.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  ),
}

/** A tiny SVG. The server's presign refuses SVG (raster types only). */
export const TINY_SVG = {
  name: 'e2e-logo.svg',
  mimeType: 'image/svg+xml',
  buffer: Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
  ),
}

/**
 * A PNG one byte over the 10MB limit the settings page checks. Built on call
 * so a spec that imports this file does not hold 10MB for nothing. Only the
 * size is read before the page refuses it, so the bytes are zeros.
 */
export function oversizedPngFile() {
  return {
    name: 'e2e-too-large.png',
    mimeType: 'image/png',
    buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
  }
}
