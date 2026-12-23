import { RefObject, useRef, useState } from 'react'
import { Alert } from 'react-native'
import { useIsFocused } from '@react-navigation/native'
import { MapRef } from '@maplibre/maplibre-react-native'
import i18next from 'i18next'
import { errorHaptic } from 'src/utils/helpers/hapticFeedbackHelper'
import { checkPointForWater, WaterCheckResult } from 'src/utils/map/waterCheck'

// Warns when a point is marked in water. See src/utils/map/waterCheck.ts for
// how the map is read and why it is a warning the user can override, never a
// block. Screens mark points in two ways, and the hook has one mode for each:
//
// - Pin screens (tap to place, then confirm): call checkPin when the pin
//   moves, retry from the map's settle events, and wrap the confirm action in
//   confirmPin. The warning shows as soon as the pin lands, and again on
//   confirm if the user chose "Fix location" but left the pin where it was.
// - Crosshair screens (the point is added the moment a button is pressed):
//   wrap the add in guard. "Keep anyway" runs the add; "Fix location" drops it.
//
// The warning is the system alert, not our AlertModal. These screens mark points
// from other sheets (averaging, Garmin, poor accuracy), and iOS cannot open a
// modal while another one is still closing: the warning never showed and the
// button did nothing. The system alert has its own window.
const useWaterCheck = (mapRef: RefObject<MapRef | null>) => {
  const [status, setStatus] = useState<WaterCheckResult>('unknown')
  const [accepted, setAccepted] = useState(false)
  // Checks are async, so a slow answer for an old pin must not land on a new
  // one. Only the check for the latest pin may write state.
  const pinRef = useRef<[number, number] | null>(null)
  const checkIdRef = useRef(0)
  // What "Keep anyway" carries on with, if anything.
  const pendingRef = useRef<(() => unknown) | null>(null)

  // One alert at a time. A pin that follows the GPS can be checked again while
  // the first warning is still open.
  const alertOpenRef = useRef(false)
  // Crosshair mode: a check can take a second, and a second press meanwhile
  // would add the point twice.
  const guardingRef = useRef(false)
  // These screens stay mounted under the ones opened from them, and a pin can
  // keep following the GPS there. The warning belongs to this screen only.
  const isFocused = useIsFocused()
  const focusedRef = useRef(isFocused)
  focusedRef.current = isFocused

  const warn = (onKeep?: () => unknown) => {
    pendingRef.current = onKeep ?? null
    if (alertOpenRef.current || !focusedRef.current) return
    alertOpenRef.current = true
    errorHaptic()
    Alert.alert(
      i18next.t('label.point_in_water'),
      i18next.t('label.point_in_water_message'),
      [
        { text: i18next.t('label.keep_anyway'), onPress: keepAnyway },
        { text: i18next.t('label.fix_location'), style: 'cancel', onPress: onFix },
      ],
      { cancelable: false },
    )
  }

  const onFix = () => {
    alertOpenRef.current = false
    pendingRef.current = null
  }

  const keepAnyway = () => {
    alertOpenRef.current = false
    const next = pendingRef.current
    pendingRef.current = null
    setAccepted(true)
    next?.()
  }

  // Pin mode. Pass null when the pin is cleared.
  const checkPin = async (coords: [number, number] | null) => {
    const checkId = ++checkIdRef.current
    pinRef.current = coords
    pendingRef.current = null
    setStatus('unknown')
    setAccepted(false)
    if (!coords) return
    const result = await checkPointForWater(mapRef.current, coords)
    if (checkIdRef.current !== checkId) return
    setStatus(result)
    if (result === 'water') warn()
  }

  // 'unknown' means the map had nothing to read yet: the pin was dropped
  // while the camera was still flying to it, or tiles had not arrived. Both
  // end in a region-change or render-finished event, so call this from those.
  const retry = () => {
    const coords = pinRef.current
    if (coords && status === 'unknown') checkPin(coords)
  }

  const confirmPin = (proceed: () => unknown) => {
    if (status === 'water' && !accepted) {
      warn(proceed)
      return
    }
    proceed()
  }

  // Crosshair mode.
  const guard = async (coords: number[], proceed: () => unknown) => {
    if (!coords || coords.length < 2) {
      await proceed()
      return
    }
    if (guardingRef.current) return
    guardingRef.current = true
    let result: WaterCheckResult
    try {
      result = await checkPointForWater(mapRef.current, [coords[0], coords[1]])
    } finally {
      guardingRef.current = false
    }
    if (result === 'water') {
      warn(proceed)
      return
    }
    await proceed()
  }

  return {
    isWater: status === 'water',
    checkPin,
    retry,
    confirmPin,
    guard,
  }
}

export default useWaterCheck
