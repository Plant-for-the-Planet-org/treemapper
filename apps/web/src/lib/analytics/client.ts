import posthog from 'posthog-js'
import type { CaptureResult, Properties } from 'posthog-js'
import type { AnalyticsEventName, AnalyticsEventProps } from './events'

// The one place an event leaves the web dashboard. Mirrors the mobile app's
// src/utils/analytics.ts: same PostHog project, same person id (the
// TreeMapper user uid), so one person's web and phone activity join up.
//
// Consent works like mobile, within what EU cookie law allows on the web:
//
// - pending  (not asked yet): PostHog sends nothing and stores nothing. Our
//   own events are held in memory and sent once the person answers. Memory
//   does not survive a full page load, which is why the ask after sign-in is
//   a dialog that must be answered (component/analytics/AnalyticsConsent.tsx):
//   sign-up and onboarding happen right after it. Signed-out pages are never
//   asked, so their events only arrive from a browser that already answered.
// - granted: normal cookies, identify() with the user uid.
// - denied:  cookieless. PostHog counts the visit with a hash made on its
//   servers; nothing is stored in the browser except the answer itself.
//
// PostHog keeps the answer (get_explicit_consent_status). reset() clears it,
// which is why logout asks again: the next person on a shared computer must
// not inherit the last one's choice.
//
// Analytics must never break the app, so every call here swallows errors.

const TOKEN = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN

// Analytics runs on the production site only. Each check catches a case the
// others miss:
// - NODE_ENV: `next dev` is never production, whatever the .env says.
// - NEXT_PUBLIC_MODE: the dev app is a real production build, but heroku.yml
//   builds it with MODE "development", so it stays off there.
// - hostname: a local `next build && next start` with MODE set to
//   "production" (done to see production photos) still runs on localhost.
// Read the env names directly: Next only inlines a literal
// process.env.NEXT_PUBLIC_* reference.
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\])$|\.local$/i

function isProductionSite() {
  if (process.env.NODE_ENV !== 'production') return false
  if (process.env.NEXT_PUBLIC_MODE !== 'production') return false
  return !LOCAL_HOST.test(window.location.hostname)
}

// Same-origin path that next.config.ts rewrites to PostHog's EU hosts, so
// ad blockers that drop *.posthog.com still let events through. Keep it
// bland: blockers catch paths like /analytics, /tracking or /posthog.
const RELAY_PATH = '/relay'

export type ConsentStatus = 'granted' | 'denied' | 'pending'
export type ConsentSource = 'first_ask' | 'profile'

export interface AnalyticsUser {
  uid: string
  country?: string | null
  type?: string | null
  locale?: string | null
  impersonated?: boolean | null
}

interface HeldEvent {
  event: AnalyticsEventName
  properties: Properties
  timestamp: Date
}

// Enough for a first session (sign-up, onboarding, first project); past
// this, the oldest are dropped rather than growing without bound.
const MAX_HELD = 100

let ready = false
let currentUser: AnalyticsUser | null = null
const held: HeldEvent[] = []
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach(listener => {
    try {
      listener()
    } catch {
      // A broken listener must not stop the others.
    }
  })
}

// A superadmin acting as someone else sees that person's projects as that
// person. Nothing from that session belongs to either of them, so it is not
// sent at all.
function isImpersonating() {
  return !!currentUser?.impersonated
}

// Every URL PostHog records loses its query string and hash, except utm_*
// tags. The query is where secrets travel here: Auth0 returns with ?code=
// and ?state=, and invite links carry ids.
function scrubUrl(value: unknown): unknown {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return value
  try {
    const url = new URL(value)
    const kept = new URLSearchParams()
    url.searchParams.forEach((v, k) => {
      if (k.toLowerCase().startsWith('utm_')) kept.append(k, v)
    })
    url.search = kept.toString()
    url.hash = ''
    return url.toString()
  } catch {
    return value
  }
}

function scrubUrls(props: Properties | undefined) {
  if (!props) return
  for (const key of Object.keys(props)) {
    if (/url|referrer/i.test(key)) props[key] = scrubUrl(props[key])
  }
}

function beforeSend(result: CaptureResult | null): CaptureResult | null {
  if (!result) return result
  if (isImpersonating()) return null
  result.properties = {
    ...result.properties,
    platform: 'web',
    // No location from the IP address. PostHog otherwise adds city, postal
    // code and rough coordinates to every event, even with IP discard on in
    // the project, and the consent text promises no locations.
    $geoip_disable: true,
  }
  scrubUrls(result.properties)
  scrubUrls(result.$set)
  scrubUrls(result.$set_once)
  return result
}

/**
 * Starts PostHog once, from src/instrumentation-client.ts. Off the production
 * site (local dev, the dev app) or without a project token (forks) it does
 * nothing, and every other call here is a no-op: no events, no consent
 * dialog, no usage-data setting on the profile.
 */
export function initAnalytics() {
  if (ready || !TOKEN || typeof window === 'undefined' || !isProductionSite()) return
  try {
    posthog.init(TOKEN, {
      api_host: RELAY_PATH,
      ui_host: 'https://eu.posthog.com',
      // Recommended settings as of this date. Among them: a $pageview on
      // every client-side route change, and $pageleave.
      defaults: '2026-08-30',
      cookieless_mode: 'on_reject',
      person_profiles: 'identified_only',
      // Only the named events in events.ts, plus page views. Click
      // autocapture is also off in the project settings.
      autocapture: false,
      capture_dead_clicks: false,
      // Screens hold maps, names and emails; no recordings.
      disable_session_recording: true,
      // No feature flags and no remote config. Without this the SDK calls
      // /flags on every page, even before the consent answer, and features
      // switched on in PostHog's project settings (replay, heatmaps, web
      // vitals, surveys) would start running here without a code change.
      // What the dashboard collects stays decided in this file.
      advanced_disable_flags: true,
      capture_performance: false,
      before_send: beforeSend,
    })
    ready = true
  } catch {
    ready = false
  }
}

export function isAnalyticsReady() {
  return ready
}

export function getConsent(): ConsentStatus | 'unavailable' {
  if (!ready) return 'unavailable'
  try {
    return posthog.get_explicit_consent_status()
  } catch {
    return 'unavailable'
  }
}

export function subscribeToConsent(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function identifyCurrentUser() {
  const user = currentUser
  if (!user || isImpersonating()) return
  if (posthog.get_explicit_consent_status() !== 'granted') return
  if (posthog.get_distinct_id() === user.uid) return
  // Person properties are the same coarse fields mobile sends. No name,
  // email or anything typed into the app.
  posthog.identify(user.uid, {
    country: user.country || null,
    user_type: user.type || null,
    locale: user.locale || null,
  })
}

function sendHeld() {
  if (isImpersonating()) {
    held.length = 0
    return
  }
  const queue = held.splice(0, held.length)
  for (const item of queue) {
    posthog.capture(item.event, item.properties, { timestamp: item.timestamp })
  }
}

/**
 * Tells analytics who is signed in. Called whenever the TreeMapper profile
 * loads or changes; null while it is not known yet.
 */
export function setAnalyticsUser(user: AnalyticsUser | null) {
  if (!ready) return
  try {
    if (!user) {
      // Not known yet is not the same as signed out: logout() calls
      // resetAnalytics() itself.
      currentUser = null
      notify()
      return
    }
    // Someone else signed in on this browser without the last person
    // logging out (an expired session, say). Start over so the new person
    // is asked for themselves and nothing joins the old profile.
    if (
      !user.impersonated &&
      posthog._isIdentified() &&
      posthog.get_distinct_id() !== user.uid
    ) {
      held.length = 0
      posthog.reset()
    }
    currentUser = user
    if (isImpersonating()) held.length = 0
    identifyCurrentUser()
    notify()
  } catch {
    // Analytics must never affect the app.
  }
}

/**
 * Records the person's answer. `source` says where they gave it.
 */
export function setConsent(choice: 'granted' | 'denied', source: ConsentSource) {
  if (!ready) return
  try {
    const previous = posthog.get_explicit_consent_status()
    if (previous === choice) return
    if (choice === 'granted') {
      // From "no" to "yes": a fresh id, so nothing from the anonymous time
      // joins their profile. reset() clears consent, so it goes first.
      if (previous === 'denied') posthog.reset()
      posthog.opt_in_capturing({ captureEventName: false })
      identifyCurrentUser()
    } else {
      // From "yes" to "no": unlink this browser from their profile.
      if (previous === 'granted') posthog.reset()
      posthog.opt_out_capturing()
    }
    posthog.capture('analytics_consent_updated', {
      granted: choice === 'granted',
      previous,
      source,
    })
    // The page they are on is counted by the SDK itself: opting in or out
    // sends its first $pageview. Adding one here doubled it.
    if (previous === 'pending') sendHeld()
  } catch {
    // Analytics must never affect the app.
  }
  notify()
}

/** Call on logout, before leaving the page. */
export function resetAnalytics() {
  if (!ready) return
  try {
    held.length = 0
    currentUser = null
    posthog.reset()
  } catch {
    // Analytics must never block logout.
  }
  notify()
}

type PropsArgs<E extends AnalyticsEventName> =
  AnalyticsEventProps[E] extends undefined ? [] : [properties: AnalyticsEventProps[E]]

/**
 * Sends one event from the catalogue in events.ts. Undefined values are
 * left out, not sent as null: absent and null mean different things in a
 * PostHog breakdown.
 */
export function track<E extends AnalyticsEventName>(event: E, ...args: PropsArgs<E>) {
  if (!ready || isImpersonating()) return
  try {
    const properties: Properties = {}
    const raw = (args[0] ?? {}) as Record<string, unknown>
    for (const [key, value] of Object.entries(raw)) {
      if (value !== undefined) properties[key] = value
    }
    if (posthog.get_explicit_consent_status() === 'pending') {
      if (held.length >= MAX_HELD) held.shift()
      held.push({ event, properties, timestamp: new Date() })
      return
    }
    posthog.capture(event, properties)
  } catch {
    // Analytics must never affect the app.
  }
}

/**
 * Short text for a failure `reason`, never a whole response body. Takes a
 * thrown error, a string, or an API envelope ({ statusCode, code, message }).
 * The envelope's `code` wins when there is one: it is a stable string set by
 * the server's HttpExceptionFilter, groups cleanly in a breakdown, and cannot
 * carry anything a person typed, where a message sometimes can.
 */
export function failureReason(error: unknown): string {
  let text = ''
  if (typeof error === 'string') text = error
  else if (error && typeof error === 'object') {
    const e = error as { code?: unknown; message?: unknown; statusCode?: unknown }
    if (typeof e.code === 'string' && e.code.trim()) text = e.code
    else if (typeof e.message === 'string') text = e.message
    else if (typeof e.statusCode === 'number') text = `http_${e.statusCode}`
  }
  text = text.trim() || 'unknown'
  return text.length > 120 ? `${text.slice(0, 117)}...` : text
}
