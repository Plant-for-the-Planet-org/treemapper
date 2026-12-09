import { signInFromAccessToken } from '@/lib/auth/token-claims'
import { track } from './client'
import type { AuthMethod, SignupSource } from './events'

// login_completed and signup_completed (D1, D2).
//
// A fresh sign-in is the Auth0 code exchange in AuthInitializer; a restored
// or silently renewed session is not one. Whether it was a brand-new account
// is only known once the TreeMapper profile loads: the server makes the user
// row on the first API call after sign-in, so a row made after the token was
// issued belongs to someone who just signed up. Both times come from servers
// (Auth0's `iat`, our `createdAt`), so the person's clock cannot skew it.
//
// Kept in memory, not in storage: nothing analytics-related is written to the
// browser before the person answers the consent card. /redirecting hands
// over to the app with a client-side navigation, so memory survives it.

const CONNECTION_METHODS: Record<string, AuthMethod> = {
  auth0: 'email',
  'google-oauth2': 'google',
  apple: 'apple',
  facebook: 'facebook',
}

// Slack for the gap between Auth0's clock and ours.
const CLOCK_SLACK_SECONDS = 60

let freshSignIn: { method: AuthMethod; issuedAt: number | undefined } | null = null

/** Call right after a successful Auth0 code exchange. */
export function noteFreshSignIn(accessToken: string) {
  const { connection, issuedAt } = signInFromAccessToken(accessToken)
  const method = (connection && CONNECTION_METHODS[connection]) || 'other'
  freshSignIn = { method, issuedAt }
  track('login_completed', { method })
}

/**
 * Call when the TreeMapper profile has loaded. Does nothing unless a fresh
 * sign-in happened in this page; fires signup_completed at most once.
 */
export function noteProfileLoaded(createdAt: string | undefined, source: SignupSource) {
  const pending = freshSignIn
  if (!pending) return
  freshSignIn = null
  if (!createdAt || pending.issuedAt === undefined) return
  const created = Date.parse(createdAt) / 1000
  if (Number.isNaN(created)) return
  if (created >= pending.issuedAt - CLOCK_SLACK_SECONDS) {
    track('signup_completed', { method: pending.method, source })
  }
}
