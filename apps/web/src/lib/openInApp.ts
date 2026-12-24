// Opens the TreeMapper app on the screen where a tree is added. The app reads
// this link in apps/mobile/src/hooks/useDeeplink.ts.
import { isInsideMobileApp } from '@/lib/mobileApp'

// How long the app gets to take over. Kept short, as anyone without the app
// waits this long. An app that opens later still opens.
const APP_OPEN_MS = 1000

/** The phone or tablet system this browser runs on, or null on a computer. */
export const mobilePlatform = (): 'ios' | 'android' | null => {
  const ua = navigator.userAgent
  const phone = /Android/i.test(ua) ? 'android' : /iPhone|iPad|iPod/i.test(ua) ? 'ios' : null
  // A computer's browser in phone mode changes the user agent but not
  // `platform`. It has no app to open.
  if (phone) return /^(Mac|Win)/.test(navigator.platform) ? null : phone
  // iPads say they are a Mac; a Mac has no touch screen.
  if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return 'ios'
  return null
}

/**
 * Opens the app. Calls `openWebForm` when it does not take over, which is how a
 * browser behaves with no app installed.
 */
export const openAddTreeInApp = (
  projectUid: string,
  platform: 'ios' | 'android',
  openWebForm: () => void,
) => {
  const target = `add-tree?project=${encodeURIComponent(projectUid)}`

  // Already in the app: its Overview screen catches this link.
  if (isInsideMobileApp()) {
    window.location.href = `treemapper://${target}`
    return
  }

  // No browser says whether the app opened. If this page is still on screen
  // after a moment, it did not.
  const timer = setTimeout(() => {
    document.removeEventListener('visibilitychange', cancel)
    openWebForm()
  }, APP_OPEN_MS)
  const cancel = () => {
    if (!document.hidden) return
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', cancel)
  }
  document.addEventListener('visibilitychange', cancel)

  // No `package` in the Android link on purpose: with it, a phone without the
  // app is sent to the Play Store instead of staying on this page.
  window.location.href = platform === 'android'
    ? `intent://${target}#Intent;scheme=treemapper;end`
    : `treemapper://${target}`
}
