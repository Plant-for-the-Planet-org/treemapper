/**
 * Where a page is reachable from outside: the share image and canonical links,
 * and the address printed in the share row. Without it Next builds the first
 * two from `http://localhost:<port>`, and every preview in WhatsApp, LinkedIn
 * or X comes up without a picture.
 *
 * Read when the page is built, not when the app is, so each deployment uses its
 * own config var. The browser has no such var and gets the production address,
 * which only the editor's preview ever shows.
 */
export function siteOrigin(): string {
  try {
    return new URL(process.env.DASHBOARD_URL ?? '').origin
  } catch {
    return 'https://dash.treemapper.app'
  }
}
