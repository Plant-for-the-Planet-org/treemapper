// Where the web dashboard lives, for screens that show one of its pages.
//
// In development this is the web dev server on your machine (run `npm run dev`
// in apps/web). The iOS simulator reaches localhost directly. Android needs the
// port forwarded once per emulator or device: `adb reverse tcp:3000 tcp:3000`.
// Keep it on localhost, not a LAN address: browsers treat localhost as secure,
// and the Next dev server only trusts localhost by default.
//
// Release builds must never point at localhost, so they use the live site.
export const WEB_DASHBOARD_URL = __DEV__
  ? 'http://localhost:3000'
  : 'https://dash.treemapper.app'

/** The project's overview page, or the dashboard's own landing without one. */
export const webOverviewUrl = (projectId?: string) =>
  projectId
    ? `${WEB_DASHBOARD_URL}/project/${encodeURIComponent(projectId)}/overview`
    : WEB_DASHBOARD_URL
