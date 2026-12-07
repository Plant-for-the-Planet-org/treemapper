import { useEffect, useRef } from 'react'
import { AppState } from 'react-native'
import { useDispatch, useSelector } from 'react-redux'
import * as StoreReview from 'expo-store-review'
import { usePostHog } from 'posthog-react-native'
import { RootState } from 'src/store'
import { markRatingActiveDay, markRatingAsked } from 'src/store/slice/appStateSlice'
import { isGuideRunning } from 'src/guide/guideStore'
import { captureAnalyticsEvent, AnalyticsEvents } from 'src/utils/analytics'
import {
  ASK_DELAY_MS,
  defaultRatingState,
  shouldAskForReview,
} from 'src/utils/helpers/appHelper/appRating'

/**
 * Fires the store's own review card. Only when the native card exists: without
 * it, expo-store-review falls back to opening the store page, which would throw
 * the user out of the app without them asking. Resolves whether the call was
 * made; the store never says whether the card actually appeared.
 */
async function requestStoreReview(): Promise<boolean> {
  try {
    if (await StoreReview.isAvailableAsync()) {
      await StoreReview.requestReview()
      return true
    }
  } catch {
    // A review request must never affect the app.
  }
  return false
}

/**
 * Asks for a store review at a happy moment, once enough real use has built up
 * (rules and numbers in appRating.ts). Draws nothing itself: the card is the
 * store's, and the stores do not allow a question of our own before it.
 *
 * - Counts days of use on launch and on every return to the foreground.
 * - Screens report a finished save with `registerRatingEvent()`. Right after
 *   that count rises, and only then, the card is requested if one is due. So it
 *   never opens on launch or in the middle of a capture.
 *
 * Mounted once at the app root, inside the Redux and PostHog providers.
 */
const AppRatingGate = () => {
  const dispatch = useDispatch()
  const posthog = usePostHog()
  // Installs that persisted appState before this field existed rehydrate
  // without it, so fall back to the default.
  const rating = useSelector(
    (state: RootState) => state.appState.rating ?? defaultRatingState,
  )
  const eventCount = rating.eventCount ?? 0

  // The timer reads the latest values, not the ones from when it was set.
  const ratingRef = useRef(rating)
  ratingRef.current = rating
  const posthogRef = useRef(posthog)
  posthogRef.current = posthog
  // Starts at the rehydrated count, so launching the app is never a "rise".
  const lastEventCount = useRef(eventCount)
  // At most one request per app session, whatever happens.
  const askedThisSession = useRef(false)

  useEffect(() => {
    dispatch(markRatingActiveDay(Date.now()))
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') dispatch(markRatingActiveDay(Date.now()))
    })
    return () => subscription.remove()
  }, [dispatch])

  useEffect(() => {
    const rose = eventCount > lastEventCount.current
    lastEventCount.current = eventCount
    if (!rose || askedThisSession.current) return
    if (!shouldAskForReview(ratingRef.current, Date.now())) return

    const timer = setTimeout(async () => {
      // Check again after the wait. A guided tour keeps its card on screen and
      // the user is still learning: skip, and try at the next save instead.
      if (AppState.currentState !== 'active' || isGuideRunning()) return
      if (askedThisSession.current) return
      if (!shouldAskForReview(ratingRef.current, Date.now())) return
      askedThisSession.current = true

      const requested = await requestStoreReview()
      // Stamped only when the call was made. Where the card cannot exist (no
      // store on the device) nothing is spent, and the next save tries again.
      if (requested) dispatch(markRatingAsked(Date.now()))
      captureAnalyticsEvent(posthogRef.current, AnalyticsEvents.APP_RATING_PROMPT, {
        action: 'requested',
        requested,
        event_count: ratingRef.current.eventCount,
        active_days: ratingRef.current.activeDays,
      })
    }, ASK_DELAY_MS)

    return () => clearTimeout(timer)
  }, [eventCount, dispatch])

  return null
}

export default AppRatingGate
