// What the TreeMapper mobile app tells the dashboard when it shows a page in its
// own web view (apps/mobile/src/screens/OverviewView.tsx). The app sets this
// before any page script runs, on every page load, so a normal browser never
// has it. The project is not in here: it is in the address the app opens.
declare global {
  interface Window {
    __TREEMAPPER_APP__?: { embedded?: boolean }
  }
}

/**
 * True when this page is shown inside the mobile app. Always false on the
 * server, so only use it in markup that first renders in the browser. For
 * layout only: anyone can set the flag, so never use it for access.
 */
export const isInsideMobileApp = () =>
  typeof window !== 'undefined' && window.__TREEMAPPER_APP__?.embedded === true
