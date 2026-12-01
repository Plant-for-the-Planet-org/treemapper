import React, { RefObject, useRef, useState } from 'react'
import { MapRef } from '@maplibre/maplibre-react-native'
import i18next from 'i18next'
import AlertModal from 'src/components/common/AlertModal'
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
// Either way, render `modal` once somewhere in the screen.
const useWaterCheck = (mapRef: RefObject<MapRef | null>) => {
  const [status, setStatus] = useState<WaterCheckResult>('unknown')
  const [accepted, setAccepted] = useState(false)
  const [visible, setVisible] = useState(false)
  // Checks are async, so a slow answer for an old pin must not land on a new
  // one. Only the check for the latest pin may write state.
  const pinRef = useRef<[number, number] | null>(null)
  // What "Keep anyway" carries on with, if anything.
  const pendingRef = useRef<(() => unknown) | null>(null)

  const warn = (onKeep?: () => unknown) => {
    errorHaptic()
    pendingRef.current = onKeep ?? null
    setVisible(true)
  }

  // Pin mode. Pass null when the pin is cleared.
  const checkPin = async (coords: [number, number] | null) => {
    pinRef.current = coords
    pendingRef.current = null
    setStatus('unknown')
    setAccepted(false)
    setVisible(false)
    if (!coords) return
    const result = await checkPointForWater(mapRef.current, coords)
    if (pinRef.current !== coords) return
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
    const result = await checkPointForWater(mapRef.current, [coords[0], coords[1]])
    if (result === 'water') {
      warn(proceed)
      return
    }
    await proceed()
  }

  const onFix = () => {
    pendingRef.current = null
    setVisible(false)
  }

  const onKeep = () => {
    const next = pendingRef.current
    pendingRef.current = null
    setAccepted(true)
    setVisible(false)
    next?.()
  }

  const modal = (
    <AlertModal
      visible={visible}
      heading={i18next.t('label.point_in_water')}
      message={i18next.t('label.point_in_water_message')}
      primaryBtnText={i18next.t('label.fix_location')}
      secondaryBtnText={i18next.t('label.keep_anyway')}
      onPressPrimaryBtn={onFix}
      onPressSecondaryBtn={onKeep}
      showSecondaryButton={true}
    />
  )

  return {
    isWater: status === 'water',
    checkPin,
    retry,
    confirmPin,
    guard,
    modal,
  }
}

export default useWaterCheck
