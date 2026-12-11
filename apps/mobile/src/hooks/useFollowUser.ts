import { RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { NativeSyntheticEvent } from 'react-native'
import { CameraRef } from '@maplibre/maplibre-react-native'
import { subscribeToLiveFixes } from './useLocationPermission'
import getUserLocation from 'src/utils/helpers/getUserLocation'
import { POOR_ACCURACY_M } from 'src/gps/constants'
import { distanceMeters } from 'src/gps/geo'
import { CornerFix, roundAccuracy } from 'src/gps/provenance'

// A live reading older than this is not "where the person is now", so a point
// marked while following falls back to the crosshair.
const FOLLOW_FIX_MAX_AGE_MS = 3000

// The crosshair counts as "on the GPS position" within the reading's own
// accuracy, and never less than this, so a centre a few metres off a sharp fix
// after a small pan still counts as measured.
const CROSSHAIR_ON_GPS_M = 10

// How far to zoom when following starts, and how long the move there takes
// before the native camera takes over.
const FOLLOW_ZOOM = 17
const FOLLOW_EASE_MS = 800

export interface MarkedPoint {
  // GeoJSON order: [longitude, latitude].
  coords: [number, number]
  fix: CornerFix
  // Too weak or too old to mark without asking.
  poor: boolean
}

/**
 * Keeps a crosshair map on the user while they walk, for screens that mark
 * points at the map centre (boundary corners, site corners, plot centres).
 *
 * Those screens used to centre on the user once and then leave the camera
 * alone, so after walking to the next corner the person had to press the
 * locate button before every mark or the corner landed where they had been.
 *
 * Following is Maplibre's own camera tracking, so it is smooth and native, and
 * both platforms end it themselves the moment the person pans: the camera
 * reports that through `onTrackUserLocationChange`, and following stays off
 * until the locate button turns it back on. While following, a point is taken
 * from the latest live reading rather than the map centre, so it is exactly
 * the reading and not wherever the camera animation happened to be.
 */
const useFollowUser = (cameraRef: RefObject<CameraRef | null>) => {
  const [following, setFollowing] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const followingRef = useRef(false)
  followingRef.current = following
  const lastLiveRef = useRef<{ coords: [number, number]; accuracy: number | null; mocked: boolean; receivedAt: number } | null>(null)

  useEffect(() => subscribeToLiveFixes(fix => {
    lastLiveRef.current = { coords: fix.coords, accuracy: fix.accuracy, mocked: fix.mocked, receivedAt: Date.now() }
  }), [])

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current)
  }, [])

  // Bring the user into view at a working zoom, then hand the camera to native
  // tracking. Tracking keeps whatever zoom it starts at, and before the first
  // move that can be the whole world.
  const follow = useCallback((center: number[] | null) => {
    if (timerRef.current) clearTimeout(timerRef.current)
    if (center && center[0] !== 0 && cameraRef.current) {
      cameraRef.current.easeTo({ center: [center[0], center[1]], zoom: FOLLOW_ZOOM, duration: FOLLOW_EASE_MS })
      timerRef.current = setTimeout(() => setFollowing(true), FOLLOW_EASE_MS + 50)
      return
    }
    setFollowing(true)
  }, [cameraRef])

  const stopFollowing = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    setFollowing(false)
  }, [])

  // Null means the native camera stopped tracking, almost always because the
  // person panned the map.
  const onTrackUserLocationChange = useCallback(
    (event: NativeSyntheticEvent<{ trackUserLocation: string | null }>) => {
      if (!event?.nativeEvent?.trackUserLocation) setFollowing(false)
    },
    [],
  )

  // Where a point marked now goes, and how it was measured.
  const readPoint = useCallback((center: number[] | null): MarkedPoint | null => {
    const live = lastLiveRef.current
    if (followingRef.current && live && Date.now() - live.receivedAt <= FOLLOW_FIX_MAX_AGE_MS) {
      const accuracy = live.accuracy !== null && live.accuracy > 0 ? live.accuracy : null
      return {
        coords: live.coords,
        fix: { source: 'gps', accuracy: accuracy !== null ? roundAccuracy(accuracy) : null, mocked: live.mocked },
        poor: accuracy === null || accuracy >= POOR_ACCURACY_M,
      }
    }
    if (!center || center.length < 2) return null
    const coords: [number, number] = [center[0], center[1]]
    const { lat, long, accuracy, isStale, mocked } = getUserLocation()
    const onGps = long !== 0 &&
      distanceMeters(lat, long, coords[1], coords[0]) <= Math.max(accuracy, CROSSHAIR_ON_GPS_M)
    const fix: CornerFix = onGps && !isStale && accuracy > 0
      ? { source: 'gps', accuracy: roundAccuracy(accuracy), mocked }
      : { source: 'map', accuracy: null, mocked: false }
    // Only a point the phone is measuring can be warned about. One placed by
    // hand away from the blue dot does not depend on the GPS at all.
    return { coords, fix, poor: onGps && (isStale || !(accuracy > 0) || accuracy >= POOR_ACCURACY_M) }
  }, [])

  return {
    following,
    follow,
    stopFollowing,
    onTrackUserLocationChange,
    trackUserLocation: following ? ('default' as const) : undefined,
    readPoint,
  }
}

export default useFollowUser
