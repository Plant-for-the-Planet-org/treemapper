import { useCallback, useEffect } from 'react'
import { AppState } from 'react-native'
import { useDispatch, useSelector } from 'react-redux'
import { useNavigation } from '@react-navigation/native'
import { usePostHog } from 'posthog-react-native'
import Bugsnag from '@bugsnag/expo'
import { RootState } from 'src/store'
import { appRealm } from 'src/db/RealmProvider'
import { markNotificationAsRead } from 'src/api/api.fetch'
import useAppMode from 'src/hooks/useAppMode'
import { updateMapBounds } from 'src/store/slice/mapBoundSlice'
import {
  clearCarouselData,
  updateInterventionFilter,
  updateRemeasurementFilter,
  updateSelectedFilters,
} from 'src/store/slice/displayMapSlice'
import { RealmSchema } from 'src/types/enum/db.enum'
import { InterventionData } from 'src/types/interface/slice.interface'
import { AnalyticsEvents, captureAnalyticsEvent } from 'src/utils/analytics'
import { AllInterventionType } from 'src/utils/constants/knownIntervention'
import { applyDue, clearDue, refreshDue } from './dueStore'
import { refreshUnread } from 'src/notifications/unread'
import { ReminderTap, onReminderTap, watchPushTaps } from './pushTap'

/** [west, south, east, north] of a project's due records, or null when there are none here. */
const boundsOfDue = (projectUid: string): number[] | null => {
  const points = [...appRealm
    .objects<InterventionData>(RealmSchema.Intervention)
    .filtered('remeasurement_required == true AND is_complete == true AND project_id == $0', projectUid)]
    .map(record => record.coords?.coordinates)
    // [0, 0] is how a record without a place reads.
    .filter(point => point?.length >= 2 && (point[0] !== 0 || point[1] !== 0))
  if (points.length === 0) return null
  const lng = points.map(point => point[0])
  const lat = points.map(point => point[1])
  const min = (list: number[]) => list.reduce((a, b) => Math.min(a, b))
  const max = (list: number[]) => list.reduce((a, b) => Math.max(a, b))
  return [min(lng), min(lat), max(lng), max(lat)]
}

/**
 * Keeps the due trees up to date and opens a reminder the user tapped. Mounted
 * once, on the home map, which stays mounted under every other screen.
 */
const useRemeasurement = () => {
  const dispatch = useDispatch()
  const navigation = useNavigation<any>()
  const posthog = usePostHog()
  const { isSimple } = useAppMode()
  const isLoggedIn = useSelector((state: RootState) => state.appState.isLoggedIn)
  // Rises when records were downloaded or uploaded. A downloaded record comes
  // without the flags.
  const recordsChangedAt = useSelector((state: RootState) => state.appState.intervention_updated)

  useEffect(() => {
    if (isLoggedIn) void refreshDue(false)
    else void clearDue()
  }, [isLoggedIn])

  useEffect(() => {
    if (isLoggedIn && recordsChangedAt) applyDue().catch(error => Bugsnag.notify(error as Error))
  }, [isLoggedIn, recordsChangedAt])

  useEffect(() => {
    if (!isLoggedIn) return
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'active') void refreshDue(false)
    })
    return () => subscription.remove()
  }, [isLoggedIn])

  const open = useCallback(async ({ projectUid, target, notificationUid }: ReminderTap) => {
    if (notificationUid) {
      // From the notification list this is counted and marked there.
      captureAnalyticsEvent(posthog, AnalyticsEvents.NOTIFICATION_OPENED, {
        notification_type: 'tree',
        category: 'remeasurement',
        source: 'push',
      })
      markNotificationAsRead(notificationUid).then(refreshUnread).catch(() => undefined)
    }
    // popTo, not navigate: from another screen, navigate puts a second Home on
    // top, and closing that one later stops reminder taps from being heard.
    // The simple view has no Plots tab.
    if (target === 'plots' && !isSimple) {
      navigation.popTo('Home', { screen: 'Plots' })
      void refreshDue()
      return
    }
    dispatch(clearCarouselData())
    dispatch(updateInterventionFilter('always'))
    dispatch(updateSelectedFilters([...AllInterventionType]))
    dispatch(updateRemeasurementFilter(true))
    navigation.popTo('Home', { screen: 'Map' })
    const zoom = () => {
      const bounds = boundsOfDue(projectUid)
      if (bounds) dispatch(updateMapBounds({ bounds: bounds as any, key: 'DISPLAY_MAP' }))
    }
    zoom()
    // The reminder can know more than the phone does.
    if (await refreshDue()) zoom()
  }, [dispatch, isSimple, navigation, posthog])

  useEffect(() => {
    if (!isLoggedIn) return
    return onReminderTap(tap => void open(tap))
  }, [isLoggedIn, open])

  useEffect(() => {
    watchPushTaps().catch(error => Bugsnag.notify(error as Error))
  }, [])
}

export default useRemeasurement
