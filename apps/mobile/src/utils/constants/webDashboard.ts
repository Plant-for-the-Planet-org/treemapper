import { Platform } from 'react-native'

// Where the web dashboard lives, for screens that show one of its pages.
//
// In development this is the web dev server on your machine (run `npm run dev`
// in apps/web). The iOS simulator reaches it on localhost. Inside the Android
// emulator localhost is the emulator itself, and 10.0.2.2 is your machine; the
// web app's next.config.ts allows that address (allowedDevOrigins). A real
// Android phone has no such address: use localhost there, with
// `adb reverse tcp:3000 tcp:3000`.
//
// Release builds must never point at your machine, so they use the live site.
const DEV_HOST = Platform.OS === 'android' ? '10.0.2.2' : 'localhost'

export const WEB_DASHBOARD_URL = __DEV__
  ? `http://${DEV_HOST}:3000`
  : 'https://dash.treemapper.app'

/** The project's overview page, or the dashboard's own landing without one. */
export const webOverviewUrl = (projectId?: string) =>
  projectId
    ? `${WEB_DASHBOARD_URL}/project/${encodeURIComponent(projectId)}/overview`
    : WEB_DASHBOARD_URL

// 10.0.2.2 only means something inside the emulator, so a copied development
// link says localhost, which works in a browser on your machine.
const SHARE_BASE_URL = __DEV__ ? 'http://localhost:3000' : WEB_DASHBOARD_URL

/**
 * The path of a dashboard address, without its query and hash. Those can hold
 * sign-in codes, invite ids or view settings, so they never leave the app.
 */
export const pathFromWebUrl = (url: string) =>
  url.match(/^https?:\/\/[^/?#]+([^?#]*)/i)?.[1] || '/'

/** The link to hand to another device: the live address plus a bare path. */
export const shareableWebUrl = (path: string) => `${SHARE_BASE_URL}${path}`
