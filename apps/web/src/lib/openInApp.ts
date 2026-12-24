// Opens the TreeMapper app on the screen where a tree is added. The app reads
// this link in apps/mobile/src/hooks/useDeeplink.ts.
import { isInsideMobileApp } from '@/lib/mobileApp'

const APP_STORE = 'https://apps.apple.com/app/treemapper/id1524353784'
const PLAY_STORE = 'https://play.google.com/store/apps/details?id=org.pftp.treemapper'
const ANDROID_PACKAGE = 'org.pftp.treemapper'

const IOS_STORE_FALLBACK_MS = 2500

/** The phone or tablet system this browser runs on, or null on a computer. */
export const mobilePlatform = (): 'ios' | 'android' | null => {
  const ua = navigator.userAgent
  if (/Android/i.test(ua)) return 'android'
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios'
  // iPads say they are a Mac; a Mac has no touch screen.
  if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return 'ios'
  return null
}

/** Opens the app, or its store page when a browser finds no app installed. */
export const openAddTreeInApp = (projectUid: string, platform: 'ios' | 'android') => {
  const target = `add-tree?project=${encodeURIComponent(projectUid)}`

  // Already in the app: its Overview screen catches this link.
  if (isInsideMobileApp()) {
    window.location.href = `treemapper://${target}`
    return
  }

  // Android browsers do the store fallback themselves with an intent link.
  if (platform === 'android') {
    window.location.href =
      `intent://${target}#Intent;scheme=treemapper;package=${ANDROID_PACKAGE};` +
      `S.browser_fallback_url=${encodeURIComponent(PLAY_STORE)};end`
    return
  }

  // iOS never says whether the app opened. If this page is still on screen
  // after a moment, it did not.
  const timer = setTimeout(() => {
    document.removeEventListener('visibilitychange', cancel)
    window.location.href = APP_STORE
  }, IOS_STORE_FALLBACK_MS)
  const cancel = () => {
    if (!document.hidden) return
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', cancel)
  }
  document.addEventListener('visibilitychange', cancel)
  window.location.href = `treemapper://${target}`
}
