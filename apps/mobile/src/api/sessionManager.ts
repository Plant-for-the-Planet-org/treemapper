import store from 'src/store/index'
import {
  updateUserToken,
  updateUserLogin,
  logoutAppUser,
  updateNewIntervention,
} from 'src/store/slice/appStateSlice'
import { resetProjectState } from 'src/store/slice/projectStateSlice'
import { resetUserDetails } from 'src/store/slice/userStateSlice'
import { appRealm } from 'src/db/RealmProvider'
import { RealmSchema } from 'src/types/enum/db.enum'
import auth0 from './auth0Client'
import NetInfo from '@react-native-community/netinfo'
import { endActivePatrolOnLogout } from 'src/patrol/patrolTracking'
import { releasePushToken } from 'src/utils/pushNotifications'

// Wipe the local data a logout should clear. Mirrors the realm hooks
// (deleteAllSyncedIntervention / deleteAllProjects / deleteAllUserSpecies) but
// runs against the singleton `appRealm`, so it works outside React. Species
// rows are kept and just un-favorited, matching the hook behaviour.
const clearLocalRealmData = () => {
  try {
    appRealm.write(() => {
      appRealm.delete(
        appRealm.objects(RealmSchema.Intervention).filtered('status == "SYNCED"'),
      )
      appRealm.delete(appRealm.objects(RealmSchema.Projects))
      const userSpecies = appRealm
        .objects(RealmSchema.ScientificSpecies)
        .filtered('isUserSpecies == true')
      userSpecies.forEach((specie: any) => {
        specie.isUserSpecies = false
        specie.isUploaded = false
        specie.isUpdated = true
      })
    })
  } catch (err) {
    console.error('Realm cleanup during logout failed', err)
  }
}

// Full logout callable from anywhere (React or plain modules). Clears the
// stored Auth0 credentials silently (no browser round-trip), wipes local data,
// and resets Redux so the UI flips to logged-out. Redux is always reset even if
// an earlier step throws, so the app never gets stuck in a half-logged-in state.
export const forceLogout = async () => {
  try {
    await auth0.credentialsManager.clearCredentials()
  } catch (err) {
    console.error('Auth0 clearCredentials failed', err)
  }
  // The session is dead, so the server cannot be told that this phone signed
  // out. Without its token no push for this person can reach it any more.
  void releasePushToken()
  await endActivePatrolOnLogout()
  clearLocalRealmData()
  store.dispatch(resetProjectState())
  store.dispatch(updateUserLogin(false))
  store.dispatch(resetUserDetails())
  store.dispatch(logoutAppUser())
  store.dispatch(updateNewIntervention())
}

// Single shared token refresh used by BOTH the proactive expiry check
// (HomeHeader) and the reactive 401 handler (customFetch). The Auth0 SDK keeps
// the refresh token in its native store, so we never pass it in:
//   - minTtl: renew when fewer than this many seconds remain (proactive window).
//   - forceRefresh: renew now even if the local token still looks valid (used
//     after a 401, where the server has rejected the current token).
// A failed refresh logs out only when Auth0 has said the session is over (see
// isSessionDead). Concurrent callers share one in-flight request so we only
// refresh once.
let refreshInFlight: Promise<string | null> | null = null

// The only refresh failures that prove the session cannot be renewed: there is
// nothing stored to renew with, or Auth0 received the refresh token and
// rejected it (revoked, expired, password changed). These are the SDK's
// CredentialsManagerError `type` values.
const DEAD_SESSION_ERRORS = new Set([
  'NO_CREDENTIALS',
  'NO_REFRESH_TOKEN',
  'INVALID_CREDENTIALS',
  'RENEW_FAILED',
])

// Field workers often have weak or patchy signal, and a refresh that cannot
// reach Auth0 says nothing about the session. Logging out there wipes the
// project list and forces a browser sign-in the user may not have the signal
// for, so they cannot capture until they find coverage.
//
// So this is an allowlist, not "detect offline". Checking for offline misses
// weak signal: NetInfo still reports a connection while the request times
// out, and on iOS a network failure arrives as UNKNOWN_ERROR rather than
// NO_NETWORK (Android does send NO_NETWORK). Anything not on the list keeps
// the user signed in with their cached token; the next refresh tries again.
const isSessionDead = async (err: any): Promise<boolean> => {
  if (!DEAD_SESSION_ERRORS.has(err?.type)) {
    return false
  }
  // Backstop: Auth0 cannot have rejected a request that never left the phone.
  try {
    const state = await NetInfo.fetch()
    if (state.isConnected === false || state.isInternetReachable === false) {
      return false
    }
  } catch {
    // NetInfo failing is no reason to keep a session Auth0 rejected.
  }
  return true
}

export const refreshSession = (
  opts: { minTtl?: number; forceRefresh?: boolean } = {},
): Promise<string | null> => {
  if (refreshInFlight) {
    return refreshInFlight
  }
  const { minTtl = 0, forceRefresh = false } = opts
  refreshInFlight = (async () => {
    try {
      const credentials = await auth0.credentialsManager.getCredentials(
        undefined, // scope: keep the existing grant
        minTtl,
        {},
        forceRefresh,
      )
      if (!credentials?.accessToken) {
        throw new Error('No access token returned from refresh')
      }
      store.dispatch(
        updateUserToken({
          idToken: credentials.idToken,
          accessToken: credentials.accessToken,
          expiringAt: credentials.expiresAt,
          refreshToken: '',
        }),
      )
      return credentials.accessToken
    } catch (err: any) {
      if (store.getState().appState.isLoggedIn && (await isSessionDead(err))) {
        await forceLogout()
      }
      return null
    } finally {
      refreshInFlight = null
    }
  })()
  return refreshInFlight
}
