import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, InteractionManager, Linking, Platform } from 'react-native'
import * as Location from 'expo-location'
import { useDispatch } from 'react-redux'
import store from 'src/store'
import {
  updateAccuracyAuthorization,
  updatePermissionStatus,
  updateProviderStatus,
  updateServicesEnabled,
  updateUserFix,
} from 'src/store/slice/gpsStateSlice'
import { LocationAccuracyAuthorization } from 'src/types/interface/slice.interface'
import useLogManagement from './realm/useLogManagement'

// A receiver needs time to walk down from a network/cell fix (20-100 m) to a
// satellite fix (3-8 m). Until the stored fix is this old we keep the better of
// the two readings; past it we take whatever is newest, because by then the
// user has probably moved and a tight old fix is worse than a loose new one.
const FIX_STALE_MS = 20000

// GNSS accuracy legitimately fluctuates between consecutive fixes. Rejecting
// every slightly-worse reading would latch the store onto one lucky value and
// stop tracking the user, so allow this much regression when the fix is newer.
const ACCURACY_REGRESSION_TOLERANCE_M = 20

// getLastKnownPositionAsync is only a seed so the map has something to draw
// before the first live fix lands. Unbounded it will happily return a fix from
// another city recorded days ago, which is worse than showing nothing.
const LAST_KNOWN_MAX_AGE_MS = 30000
const LAST_KNOWN_MAX_ACCURACY_M = 100

// iOS exposes a navigation tier that fuses motion sensors with GNSS. It is the
// tier Apple Maps uses and it converges tighter than Highest. On Android both
// map onto PRIORITY_HIGH_ACCURACY, so Highest is already the ceiling there.
const TRACKING_ACCURACY = Platform.OS === 'ios'
  ? Location.LocationAccuracy.BestForNavigation
  : Location.LocationAccuracy.Highest

const WATCH_OPTIONS: Location.LocationOptions = {
  accuracy: TRACKING_ACCURACY,
  // Must stay 0. Any distance filter means a user standing still at a tree gets
  // no further updates, so the reading freezes at the first (worst) fix of the
  // session -- which is the single most common cause of "the GPS is wrong".
  distanceInterval: 0,
  timeInterval: 1000,
}

// One native watch shared by every mounted consumer. Each map screen mounts
// this hook (often more than one component per screen), and giving each its own
// watchPositionAsync subscription is what previously raced on mount and crashed
// Android. Refcount instead, and tear the watch down when the last one leaves.
let watchSubscription: Location.LocationSubscription | null = null
let watchStarting: Promise<void> | null = null
let watchRefCount = 0
let bestFix: { coords: number[]; accuracy: number; timestamp: number } | null = null

// A live reading as the watch delivered it, before the convergence filter
// below decides whether the store should take it. Averaging and walked
// boundaries need every reading, including the ones the store passes over.
export interface LiveGpsFix {
  // GeoJSON order: [longitude, latitude].
  coords: [number, number]
  accuracy: number | null
  // Fix time as the OS reported it. Only ever compared with other fix times.
  timestamp: number
  mocked: boolean
}

const liveFixListeners = new Set<(fix: LiveGpsFix) => void>()

// Subscribe to every live reading from the shared watch. Does not start the
// watch: the caller must also hold it, with useLocationPermission({ track }).
export const subscribeToLiveFixes = (listener: (fix: LiveGpsFix) => void) => {
  liveFixListeners.add(listener)
  return () => {
    liveFixListeners.delete(listener)
  }
}

// When the watch last delivered anything, by this phone's clock. Kept apart
// from the store's fix time because the store can hold on to a better, older
// fix for up to FIX_STALE_MS while weaker readings keep arriving, and those
// still prove the GPS is alive.
let lastLiveFixAt = 0
export const getLastLiveFixAt = () => lastLiveFixAt

// Asking on mount put the native dialog up while Realm was still opening, the
// store was still rehydrating and navigation was still mounting. A request made
// in that window can be dropped before it ever reaches the user, and
// expo-modules-core writes its own "asked" flag to SharedPreferences *before*
// showing the dialog (PermissionsService.delegateRequestToActivity). A lost
// first request therefore turns every later getForegroundPermissionsAsync()
// into 'denied' for the life of the install. Let the first screen settle first.
const PERMISSION_REQUEST_DELAY_MS = 1500

// One ask per app run, shared by every mounted consumer. Several of these hooks
// mount on the same screen, and each firing its own request only queues more
// dialogs for the same permission behind the first.
let sessionRequestAttempted = false

// Set once a request has actually come back. Until then nothing may report the
// permission as denied: expo's per-hook `status` is read once on mount and
// never refreshed, so a consumer that stood down for somebody else's ask is
// holding a pre-dialog answer, not the user's.
let sessionRequestSettled = false

// Consumers holding exactly that pre-dialog answer, waiting on whoever is
// asking. If the asker unmounts before its request lands it hands the attempt
// back, and these are woken so the ask does not leave with it.
const standbyConsumers = new Set<() => void>()

const releaseAttempt = () => {
  sessionRequestAttempted = false
  const waiting = Array.from(standbyConsumers)
  standbyConsumers.clear()
  waiting.forEach(wake => wake())
}

const readAccuracyAuthorization = (
  permission: Location.LocationPermissionResponse,
): LocationAccuracyAuthorization => {
  if (Platform.OS === 'ios') {
    if (permission.ios?.accuracy === 'reduced') return 'reduced'
    if (permission.ios?.accuracy === 'full') return 'full'
    return 'unknown'
  }
  if (permission.android?.accuracy === 'coarse') return 'reduced'
  if (permission.android?.accuracy === 'fine') return 'full'
  return 'unknown'
}

const isBetterFix = (next: Location.LocationObject): boolean => {
  if (!bestFix) return true
  const age = next.timestamp - bestFix.timestamp
  if (age > FIX_STALE_MS) return true
  if (age < 0) return false
  const nextAccuracy = next.coords.accuracy ?? Number.MAX_SAFE_INTEGER
  return nextAccuracy <= bestFix.accuracy + ACCURACY_REGRESSION_TOLERANCE_M
}

const isUsableLocation = (location: Location.LocationObject | null): location is Location.LocationObject => {
  if (!location?.coords) return false
  const { latitude, longitude } = location.coords
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false
  return !(latitude === 0 && longitude === 0)
}

// `receivedAt` is what the store records as the fix time, so every staleness
// check compares this phone's clock with itself. The OS fix time cannot be
// trusted for that on Android, where it comes from the satellites: a phone
// whose clock has drifted with no network to correct it, or one with the GNSS
// week-rollover bug, made every fix look minutes or years old (or in the
// future), and every save then warned about a stale reading. Pass null for a
// cached position, whose own time is the honest one.
const commitFix = (location: Location.LocationObject | null, receivedAt: number | null) => {
  if (!isUsableLocation(location)) return
  const { latitude, longitude, accuracy } = location.coords
  if (!isBetterFix(location)) return
  bestFix = {
    coords: [longitude, latitude],
    accuracy: accuracy ?? 0,
    timestamp: location.timestamp,
  }
  // Android reports when a fix came from a mock provider. Recorded rather than
  // rejected: a developer build legitimately mocks, but a field record built on
  // a mocked fix should be identifiable afterwards.
  store.dispatch(updateUserFix({
    ...bestFix,
    timestamp: receivedAt ?? location.timestamp,
    mocked: location.mocked === true,
  }))
}

// Every reading from the shared watch lands here.
const onWatchFix = (location: Location.LocationObject) => {
  if (!isUsableLocation(location)) return
  lastLiveFixAt = Date.now()
  // A live reading proves location services are on. Without this the tile
  // kept saying "Off" after the user switched them on from the control
  // centre, until some screen happened to re-check.
  if (!store.getState().gpsState.services_enabled) {
    store.dispatch(updateServicesEnabled(true))
  }
  const fix: LiveGpsFix = {
    coords: [location.coords.longitude, location.coords.latitude],
    accuracy: location.coords.accuracy ?? null,
    timestamp: location.timestamp,
    mocked: location.mocked === true,
  }
  liveFixListeners.forEach(listener => {
    try {
      listener(fix)
    } catch {
      // One broken listener must not stop the store from tracking.
    }
  })
  commitFix(location, lastLiveFixAt)
}

const acquireWatch = async () => {
  watchRefCount += 1
  if (watchSubscription) return
  if (!watchStarting) {
    watchStarting = (async () => {
      const subscription = await Location.watchPositionAsync(WATCH_OPTIONS, onWatchFix)
      // Every consumer may have unmounted while the native call was in flight.
      if (watchRefCount === 0) {
        subscription.remove()
        return
      }
      watchSubscription = subscription
    })().finally(() => {
      watchStarting = null
    })
  }
  await watchStarting
}

const releaseWatch = () => {
  watchRefCount = Math.max(0, watchRefCount - 1)
  if (watchRefCount > 0) return
  watchSubscription?.remove()
  watchSubscription = null
  // Drop the convergence baseline so the next screen starts clean rather than
  // comparing new fixes against one recorded somewhere else.
  bestFix = null
}

// Re-read what the user may have changed outside the app. Precise location and
// the device location switch are both changed in Settings, and nothing else
// tells a running app: the tile kept saying "Approx." after precise location
// was turned back on, until the next screen mounted.
const recheckLocationState = async () => {
  try {
    const permission = await Location.getForegroundPermissionsAsync()
    if (permission.status === Location.PermissionStatus.GRANTED) {
      store.dispatch(updatePermissionStatus('granted'))
      store.dispatch(updateAccuracyAuthorization(readAccuracyAuthorization(permission)))
    }
    store.dispatch(updateServicesEnabled(await Location.hasServicesEnabledAsync()))
  } catch {
    // Best effort. The next screen to mount checks again.
  }
}

let appStateSubscription: { remove: () => void } | null = null
const ensureForegroundRecheck = () => {
  if (appStateSubscription) return
  appStateSubscription = AppState.addEventListener('change', state => {
    if (state === 'active') void recheckLocationState()
  })
}

/**
 * Ask for precise location again, for a user who granted only approximate.
 *
 * Android 12+ shows its own "use precise location" dialog when the app asks
 * again, unless the user has blocked further asks. Whenever precise location
 * is still off afterwards (the dialog was blocked, or never shown) the app's
 * page in Settings opens, because a button that visibly does nothing is the
 * worst outcome here. iOS has no such dialog that expo-location can show, so it
 * always goes to Settings. The foreground re-check above picks up the answer
 * when the user comes back.
 */
export const requestPreciseLocation = async (): Promise<void> => {
  if (Platform.OS === 'android') {
    try {
      const result = await Location.requestForegroundPermissionsAsync()
      sessionRequestSettled = true
      if (result.status === Location.PermissionStatus.GRANTED) {
        const authorization = readAccuracyAuthorization(result)
        store.dispatch(updateAccuracyAuthorization(authorization))
        if (authorization === 'full') return
      }
    } catch {
      // Fall through to Settings.
    }
  }
  await Linking.openSettings().catch(() => null)
}

/**
 * Help the user switch device location on. Android has a system dialog for it;
 * iOS does not let an app open the location switch itself, so the app's own
 * Settings page is the nearest place.
 */
export const turnOnLocationServices = async (): Promise<void> => {
  if (Platform.OS === 'android') {
    try {
      await Location.enableNetworkProviderAsync()
      await recheckLocationState()
      return
    } catch {
      // Declined, or the dialog is unavailable: Settings is the way left.
    }
  }
  await Linking.openSettings().catch(() => null)
}

interface Options {
  // Opt in to the shared live watch. Screens that capture or display the user's
  // position want this; transient sheets that only read the last value do not.
  track?: boolean
}

const useLocationPermission = (options: Options = {}) => {
  const { track = false } = options
  const [status, requestForegroundPermissionsAsync, getForegroundPermissionsAsync] = Location.useForegroundPermissions()
  // Bumped when an asker hands its attempt back, to re-run the effect below in
  // a consumer that had stood down for it.
  const [askEpoch, setAskEpoch] = useState(0)

  const dispatch = useDispatch()
  const { addNewLog } = useLogManagement()

  const logLocationError = useCallback((message: string, error: unknown) => {
    addNewLog({
      logType: 'LOCATION',
      message,
      logLevel: 'error',
      statusCode: '',
      logStack: JSON.stringify(error),
    })
  }, [addNewLog])

  // Lets the watch effect log without taking a dependency on the logger.
  const logLocationErrorRef = useRef(logLocationError)
  logLocationErrorRef.current = logLocationError

  // The device-level location toggle is independent of app permission: it can
  // be off while the permission reads as granted, and then every fix request
  // simply never resolves. getProviderStatusAsync additionally reports which
  // Android providers are switched on -- GPS for satellites, NETWORK for the
  // Wi-Fi and cell assist that makes a first fix arrive in seconds instead of
  // a minute. iOS exposes neither, so those flags stay at their defaults there.
  const refreshProviderStatus = useCallback(async (
    authorization: LocationAccuracyAuthorization,
  ) => {
    try {
      const status = await Location.getProviderStatusAsync()
      dispatch(updateServicesEnabled(status.locationServicesEnabled))
      if (Platform.OS === 'android') {
        dispatch(updateProviderStatus({
          gps: status.gpsAvailable ?? true,
          network: status.networkAvailable ?? true,
        }))
      }
      // One readable line per grant, so a field report can be checked against
      // what the device was actually doing rather than guessed at.
      addNewLog({
        logType: 'LOCATION',
        message: `GPS state: permission=${authorization}`
          + `, services=${status.locationServicesEnabled}`
          + (Platform.OS === 'android'
            ? `, gpsProvider=${status.gpsAvailable}, networkProvider=${status.networkAvailable}`
            : ''),
        logLevel: status.locationServicesEnabled && authorization === 'full' ? 'info' : 'warn',
        statusCode: '',
      })
      if (!status.locationServicesEnabled && Platform.OS === 'android') {
        // Shows Android's own "improve location accuracy" dialog, which turns
        // the network provider back on. Rejects when the user declines, which
        // is a choice rather than an error.
        await Location.enableNetworkProviderAsync().catch(() => null)
      }
      return status.locationServicesEnabled
    } catch (error) {
      logLocationError('Location provider status', error)
      return true
    }
  }, [dispatch, addNewLog, logLocationError])

  const seedFromLastKnown = useCallback(async () => {
    try {
      const lastLocation = await Location.getLastKnownPositionAsync({
        maxAge: LAST_KNOWN_MAX_AGE_MS,
        requiredAccuracy: LAST_KNOWN_MAX_ACCURACY_M,
      })
      commitFix(lastLocation, null)
    } catch (error) {
      logLocationError('Last Known location', error)
    }
  }, [logLocationError])

  const fetchAndDispatchLocation = useCallback(async () => {
    await seedFromLastKnown()
    try {
      const fix = await Location.getCurrentPositionAsync({ accuracy: TRACKING_ACCURACY })
      commitFix(fix, Date.now())
    } catch (error) {
      logLocationError('Current location', error)
    }
  }, [seedFromLastKnown, logLocationError])

  const applyGrantedPermission = useCallback(
    async (permission: Location.LocationPermissionResponse) => {
      dispatch(updatePermissionStatus('granted'))
      const authorization = readAccuracyAuthorization(permission)
      dispatch(updateAccuracyAuthorization(authorization))
      if (authorization === 'reduced') {
        // Nothing we pass to the location manager can lift this; only the user
        // can, in Settings. Record it so the UI can say so instead of showing a
        // kilometre-wide fix as though it were a GPS reading.
        addNewLog({
          logType: 'LOCATION',
          message: 'Approximate location granted, precise location is off',
          logLevel: 'warn',
          statusCode: '',
        })
      }
      await refreshProviderStatus(authorization)
      await fetchAndDispatchLocation()
    },
    [dispatch, addNewLog, refreshProviderStatus, fetchAndDispatchLocation],
  )

  const requestLocationPermission = useCallback(async () => {
    try {
      const result = await requestForegroundPermissionsAsync()
      sessionRequestSettled = true
      if (result?.status === Location.PermissionStatus.GRANTED) {
        await applyGrantedPermission(result)
      } else if (result?.status === Location.PermissionStatus.DENIED) {
        dispatch(updatePermissionStatus('denied'))
        // The one denial line per run, written where the user actually
        // answered. Consumers that stood down for this ask stay quiet, so a
        // field report no longer shows a denial that was never put to anyone.
        addNewLog({
          logType: 'LOCATION',
          message: 'Location permission denied',
          logLevel: 'warn',
          statusCode: '',
        })
      }
    } catch (error) {
      // The ask is over either way. Leaving it unsettled would park every
      // other consumer on an answer that is never coming.
      sessionRequestSettled = true
      logLocationError('Location Permission', error)
    }
  }, [requestForegroundPermissionsAsync, applyGrantedPermission, dispatch, addNewLog, logLocationError])

  useEffect(() => {
    // status is null while the initial native fetch is in progress -- wait for it
    if (status === null) return

    if (status.status === Location.PermissionStatus.GRANTED) {
      applyGrantedPermission(status)
      return
    }

    if (sessionRequestAttempted) {
      // Somebody else has already asked and the user has answered, so what we
      // are holding is the real thing. The asker wrote the log line.
      if (sessionRequestSettled) {
        dispatch(updatePermissionStatus('denied'))
        return
      }
      // The ask is still in flight. Our own `status` predates the dialog, so
      // saying anything about it now would be guessing at the answer. Stand by
      // and let the asker report the outcome, but stay reachable in case it
      // unmounts before the dialog lands.
      const wake = () => setAskEpoch(epoch => epoch + 1)
      standbyConsumers.add(wake)
      return () => {
        standbyConsumers.delete(wake)
      }
    }

    // Deliberately not gated on UNDETERMINED. expo reports 'denied' as soon as
    // its asked-flag is set, including when the dialog was never shown, so an
    // UNDETERMINED gate leaves a lost first ask unrecoverable short of a
    // reinstall. Asking again when the user really did block it costs nothing:
    // Android resolves it straight away, without a dialog.
    sessionRequestAttempted = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let asked = false
    // runAfterInteractions first, so the delay counts from a quiet JS thread
    // rather than from mount while navigation and the map are still settling.
    const task = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => {
        asked = true
        requestLocationPermission()
      }, PERMISSION_REQUEST_DELAY_MS)
    })

    return () => {
      task.cancel()
      if (timer) clearTimeout(timer)
      // Unmounted before the ask landed: hand the one attempt back and wake
      // anyone who stood down for it, so the next screen that needs a fix
      // still gets to show the dialog.
      if (!asked) releaseAttempt()
    }
  }, [status, askEpoch])

  // Hold the shared watch for as long as this consumer is mounted and allowed.
  // Keyed only on those two facts: any other dependency here would tear the
  // native watch down and rebuild it on unrelated re-renders.
  useEffect(() => {
    if (!track) return
    if (status?.status !== Location.PermissionStatus.GRANTED) return
    // acquireWatch increments the refcount before it awaits, so this release
    // stays balanced even when the native call rejects.
    acquireWatch().catch(error => logLocationErrorRef.current('Location watch', error))
    return releaseWatch
  }, [track, status?.status])

  useEffect(() => {
    ensureForegroundRecheck()
  }, [])

  // expo reads this hook's `status` once, on mount. A user who was refused,
  // went to Settings and granted access came back to a screen that still held
  // the refusal, so the watch above never started. Refresh it on return, but
  // only while it is not granted: a granted status changing identity would
  // re-run the grant path in every mounted consumer on every foreground.
  const statusGranted = status?.status === Location.PermissionStatus.GRANTED
  useEffect(() => {
    if (statusGranted) return
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void getForegroundPermissionsAsync()
    })
    return () => subscription.remove()
  }, [statusGranted, getForegroundPermissionsAsync])

  // Re-check permission at call time instead of trusting the (possibly stale)
  // `status` closure. This is what the recenter button / auto-focus relies on,
  // so it must work on the very first grant without an app restart.
  const userCurrentLocation = useCallback(async () => {
    let permission = await Location.getForegroundPermissionsAsync()
    if (permission.status !== Location.PermissionStatus.GRANTED) {
      // Same reason as the mount effect: UNDETERMINED is not a safe gate. A
      // deliberate tap is also the right moment to put the dialog up, and it
      // is the way back for an install whose first ask was lost.
      sessionRequestAttempted = true
      permission = await requestForegroundPermissionsAsync()
      // A tap settles the question for every other consumer too.
      sessionRequestSettled = true
    }
    if (permission.status !== Location.PermissionStatus.GRANTED) {
      dispatch(updatePermissionStatus(permission.status === Location.PermissionStatus.DENIED ? 'denied' : 'undetermined'))
      return
    }
    // An explicit recenter should always move the map, so drop the convergence
    // baseline and take the fresh reading even if it is looser than the last.
    bestFix = null
    await applyGrantedPermission(permission)
  }, [requestForegroundPermissionsAsync, applyGrantedPermission, dispatch])

  return { userCurrentLocation }
}

export default useLocationPermission
