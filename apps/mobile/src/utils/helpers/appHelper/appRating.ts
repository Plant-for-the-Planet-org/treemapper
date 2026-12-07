import type { AppRatingState } from 'src/types/interface/slice.interface'

// ── Store rules this follows ─────────────────────────────────────────────────
// Only the store's own review card is shown (expo-store-review: Play In-App
// Review on Android, StoreKit on iOS). Both stores rule out the rest:
//   - Google: no question before or while the card shows, and that names
//     "Do you like the app?" as the example. The old "Enjoying TreeMapper?"
//     pre-prompt, which sent unhappy users to feedback instead, broke this.
//   - Apple (guideline 5.6.1): use the provided API; custom review prompts are
//     not allowed.
//   - Neither card may be fired from a button: the store can stay silent
//     (quota used up), so the tap looks dead.
// The stores also cap how often the card really appears (Apple: 3 times in
// 365 days; Google: an unpublished quota, roughly monthly) and never say
// whether it showed. So this file only decides when it is worth asking.
//
// Testing: a dev build on iOS shows the card every time, TestFlight never
// does. Android shows it only in a build installed from Play (internal
// testing track or internal app sharing).

// ── When to ask ──────────────────────────────────────────────────────────────
// Agreed direction (26 Nov): after about a week of real use, at a happy moment.
// The numbers below are the proposal; change them here and nowhere else.
const DAY_MS = 24 * 60 * 60 * 1000
// At least a week since the first launch that counted.
export const MIN_DAYS_SINCE_FIRST_USE = 7
// Opened on at least this many different days, so a single long first day
// does not count as a week of use.
export const MIN_ACTIVE_DAYS = 3
// At least this many finished saves, so they have done real work with the app.
export const MIN_POSITIVE_EVENTS = 2
// Time between asks. Three asks a year at most, which is Apple's own cap, so
// none is spent where the store would stay silent anyway.
export const REPROMPT_INTERVAL_DAYS = 120
// Wait after the save before asking, so the screen change has finished and
// the card lands on a settled screen rather than mid-navigation.
export const ASK_DELAY_MS = 1500

export const defaultRatingState: AppRatingState = {
  eventCount: 0,
  lastAskedAt: 0,
  firstSeenAt: 0,
  activeDays: 0,
  lastActiveDay: '',
  hasRated: false,
  dontAskAgain: false,
}

// Local calendar day as YYYY-MM-DD. Local, not UTC, because "a day of use" is
// the user's day: in UTC a field day in Madagascar or Mexico straddles two.
export function localDayKey(now: number): string {
  const d = new Date(now)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

/**
 * Whether the review card is due. Pure, so it can be checked without a device;
 * `now` is passed in rather than read here.
 */
export function shouldAskForReview(
  rating: AppRatingState | undefined,
  now: number = Date.now(),
): boolean {
  const r = { ...defaultRatingState, ...(rating ?? {}) }
  if (r.hasRated || r.dontAskAgain) return false
  if (r.firstSeenAt === 0) return false
  if (now - r.firstSeenAt < MIN_DAYS_SINCE_FIRST_USE * DAY_MS) return false
  if (r.activeDays < MIN_ACTIVE_DAYS) return false
  if (r.eventCount < MIN_POSITIVE_EVENTS) return false
  if (r.lastAskedAt !== 0 && now - r.lastAskedAt < REPROMPT_INTERVAL_DAYS * DAY_MS) return false
  return true
}
