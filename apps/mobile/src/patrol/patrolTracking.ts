import * as Location from 'expo-location'
import * as TaskManager from 'expo-task-manager'
import Bugsnag from '@bugsnag/expo'
import { appRealm } from 'src/db/RealmProvider'
import { RealmSchema } from 'src/types/enum/db.enum'
import i18next from 'src/locales'

/**
 * Background GPS for patrols.
 *
 * The OS delivers fixes to a TaskManager task, not to a component, so the track
 * keeps growing while the screen is off or another app is open:
 *
 * - Android runs it as a foreground service with a visible "Patrol active"
 *   notification. Started while the app is open, that needs only the normal
 *   location permission, not ACCESS_BACKGROUND_LOCATION, which keeps us clear
 *   of the Play Store's background-location review.
 * - iOS keeps it alive through the `location` background mode and shows the
 *   blue location pill. "While using the app" permission is enough, because the
 *   updates start in the foreground.
 *
 * Battery: the GPS radio is the cost, not JavaScript. So the OS is asked for
 * a fix only after the phone has moved DISTANCE_INTERVAL_M (iOS
 * distanceFilter, Android minUpdateDistance), at most every TIME_INTERVAL_MS
 * on Android, and fixes are handed to JS in batches (DEFERRED_INTERVAL_MS)
 * instead of one wake-up each. A ranger standing still costs almost nothing.
 * High accuracy is kept on purpose: "balanced" on Android uses wifi and cell
 * towers, which do not exist in the forests patrols happen in.
 *
 * Note: TaskManager.defineTask must run at module load, before the app
 * renders, which is why App.tsx imports this file at the top.
 */

export const PATROL_LOCATION_TASK = 'treemapper-patrol-location'

const DISTANCE_INTERVAL_M = 10
const TIME_INTERVAL_MS = 10_000
const DEFERRED_INTERVAL_MS = 30_000

/** A fix worse than this is dropped. Canopy often gives 20-40 m. */
export const MAX_ACCURACY_M = 50
/** Faster than this between two fixes is a GPS jump, not movement (180 km/h). */
const MAX_SPEED_MPS = 50
/** Steps shorter than this are GPS jitter while standing still. */
const MIN_STEP_M = 8

const EARTH_RADIUS_M = 6371008.8
const toRad = (d: number) => (d * Math.PI) / 180

export const distanceMeters = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

type Fix = { lat: number; lon: number; t: number; acc: number }

/**
 * Append the useful fixes to the active patrol.
 *
 * Exported for the foreground screen too, so a fix it already has (for a
 * photo, say) goes through the same filter as background ones.
 */
export const appendFixesToActivePatrol = (locations: Location.LocationObject[]) => {
  if (!locations?.length) return
  const patrol: any = appRealm
    .objects(RealmSchema.Patrol)
    .filtered('status == "ACTIVE"')
    .sorted('started_at', true)[0]
  if (!patrol) return

  const fixes: Fix[] = locations
    .map((l) => ({
      lat: l.coords.latitude,
      lon: l.coords.longitude,
      t: l.timestamp,
      acc: l.coords.accuracy ?? -1,
    }))
    .filter((f) => Number.isFinite(f.lat) && Number.isFinite(f.lon) && f.t >= patrol.started_at)
    .sort((a, b) => a.t - b.t)

  if (!fixes.length) return

  appRealm.write(() => {
    const pts = patrol.points
    let last: Fix | null = pts.length ? pts[pts.length - 1] : null
    for (const f of fixes) {
      if (f.acc > MAX_ACCURACY_M) continue
      if (!last) {
        pts.push(f)
        last = f
        continue
      }
      if (f.t <= last.t) continue
      const d = distanceMeters(last.lat, last.lon, f.lat, f.lon)
      // Ignore a step smaller than the fix's own error: that is the dot
      // wandering around a person who is standing still.
      if (d < Math.max(MIN_STEP_M, f.acc > 0 ? f.acc * 0.5 : 0)) continue
      if (d / ((f.t - last.t) / 1000) > MAX_SPEED_MPS) continue
      pts.push(f)
      patrol.distance_m += d
      last = f
    }
  })
}

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
  PATROL_LOCATION_TASK,
  async ({ data, error }) => {
    if (error) {
      // Usually "location services turned off". Nothing to write; the screen
      // shows the gap from the last point time.
      return
    }
    try {
      appendFixesToActivePatrol(data?.locations ?? [])
    } catch (e) {
      Bugsnag.notify(e as Error)
    }
  },
)

export const isPatrolTrackingRunning = async () => {
  try {
    return await Location.hasStartedLocationUpdatesAsync(PATROL_LOCATION_TASK)
  } catch {
    return false
  }
}

export type StartTrackingResult = { ok: true } | { ok: false; reason: 'permission' | 'services' | 'error'; message?: string }

/** Ask for permission (if needed) and start background updates. Call from a screen. */
export const startPatrolTracking = async (): Promise<StartTrackingResult> => {
  const servicesOn = await Location.hasServicesEnabledAsync().catch(() => true)
  if (!servicesOn) return { ok: false, reason: 'services' }

  let perm = await Location.getForegroundPermissionsAsync()
  if (perm.status !== 'granted') {
    perm = await Location.requestForegroundPermissionsAsync()
  }
  if (perm.status !== 'granted') return { ok: false, reason: 'permission' }

  try {
    if (await isPatrolTrackingRunning()) return { ok: true }
    await Location.startLocationUpdatesAsync(PATROL_LOCATION_TASK, {
      accuracy: Location.Accuracy.High,
      distanceInterval: DISTANCE_INTERVAL_M,
      timeInterval: TIME_INTERVAL_MS,
      deferredUpdatesInterval: DEFERRED_INTERVAL_MS,
      deferredUpdatesDistance: 0,
      activityType: Location.ActivityType.Fitness,
      // iOS auto-pause stops updates when it thinks you stopped, and in the
      // background it does not reliably resume. A patrol that pauses at a
      // river crossing must not lose the rest of the walk.
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: i18next.t('label.patrol_notification_title'),
        notificationBody: i18next.t('label.patrol_notification_body'),
        notificationColor: '#007A49',
        // Keep recording if the user swipes the app away. Ending the patrol
        // is the only thing that stops it.
        killServiceOnDestroy: false,
      },
    })
    return { ok: true }
  } catch (e: any) {
    Bugsnag.notify(e as Error)
    return { ok: false, reason: 'error', message: e?.message }
  }
}

export const stopPatrolTracking = async () => {
  try {
    if (await isPatrolTrackingRunning()) {
      await Location.stopLocationUpdatesAsync(PATROL_LOCATION_TASK)
    }
  } catch (e) {
    Bugsnag.notify(e as Error)
  }
}

/**
 * Called on logout. A patrol must not keep recording for a person who is no
 * longer signed in, so the active one is ended where it stands and the
 * location service is stopped. The patrol itself is kept: it is the only copy
 * of that walk, and it uploads when its owner signs in again.
 */
export const endActivePatrolOnLogout = async () => {
  await stopPatrolTracking()
  try {
    const active = appRealm.objects(RealmSchema.Patrol).filtered('status == "ACTIVE"')
    if (!active.length) return
    const now = Date.now()
    appRealm.write(() => {
      active.forEach((p: any) => {
        p.status = 'COMPLETED'
        p.ended_at = now
      })
    })
  } catch (e) {
    Bugsnag.notify(e as Error)
  }
}

/**
 * Bring tracking in line with the data: running if a patrol is active, stopped
 * otherwise. Covers a phone that rebooted mid-patrol (the service is gone, the
 * patrol is still ACTIVE) and a task left behind by a crash. Call it from a
 * screen, never from the background: Android 12+ refuses to start a foreground
 * service from the background.
 */
export const reconcilePatrolTracking = async () => {
  const active = appRealm.objects(RealmSchema.Patrol).filtered('status == "ACTIVE"').length > 0
  const running = await isPatrolTrackingRunning()
  if (active && !running) return startPatrolTracking()
  if (!active && running) await stopPatrolTracking()
  return { ok: true } as StartTrackingResult
}
