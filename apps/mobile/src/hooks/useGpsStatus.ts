import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import i18next from 'i18next'
import { RootState } from 'src/store'
import { Colors } from 'src/utils/constants'
import { GOOD_ACCURACY_M, LIVE_FIX_TIMEOUT_MS, POOR_ACCURACY_M } from 'src/gps/constants'
import { getLastLiveFixAt } from './useLocationPermission'

// off: device location is switched off.
// approx: the user allowed only approximate location.
// waiting: no reading yet this session.
// searching: readings have stopped arriving, so the last number is old.
// good / fair / poor: a live reading, by the shared accuracy limits.
export type GpsStatusKind = 'off' | 'approx' | 'waiting' | 'searching' | 'good' | 'fair' | 'poor'

export interface GpsStatus {
  kind: GpsStatusKind
  accuracy: number | null
  color: string
  label: string
}

/**
 * One reading of the GPS state for anything that shows it. The tile in the
 * header and the floating chip both use this, so they can never disagree.
 *
 * It re-renders once a second on purpose. "Searching" is the absence of an
 * update, so nothing in the store changes when readings stop; only a clock
 * can notice. Showing the last good number as live was the old behaviour,
 * and a green "4 m" with no signal behind it is worse than no number.
 */
const useGpsStatus = (): GpsStatus => {
  const accuracy = useSelector((state: RootState) => state.gpsState.accuracy)
  const lastFixAt = useSelector((state: RootState) => state.gpsState.last_fix_at)
  const accuracyAuthorization = useSelector((state: RootState) => state.gpsState.accuracy_authorization)
  const servicesEnabled = useSelector((state: RootState) => state.gpsState.services_enabled)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  if (!servicesEnabled) {
    return { kind: 'off', accuracy: null, color: Colors.LIGHT_RED, label: i18next.t('label.gps_status_off') }
  }
  // Approximate location caps accuracy at kilometre scale whatever we ask the
  // location manager for, so name it instead of showing that figure as a GPS
  // reading.
  if (accuracyAuthorization === 'reduced') {
    return { kind: 'approx', accuracy: null, color: Colors.LIGHT_RED, label: i18next.t('label.gps_status_approx') }
  }
  // Until a fix lands there is no accuracy to report. Showing the raw 0 read
  // as a perfect sub-metre fix, which is the opposite of the truth.
  // An accuracy of 0 means the OS gave none, which is not a perfect reading.
  if (lastFixAt === null || !(accuracy > 0)) {
    return { kind: 'waiting', accuracy: null, color: Colors.GRAY_LIGHTEST, label: '--' }
  }
  const liveAt = Math.max(lastFixAt, getLastLiveFixAt())
  if (now - liveAt > LIVE_FIX_TIMEOUT_MS) {
    return { kind: 'searching', accuracy, color: Colors.GRAY_LIGHTEST, label: i18next.t('label.gps_status_searching') }
  }
  const label = `${Math.max(1, Math.round(accuracy))} m`
  if (accuracy < GOOD_ACCURACY_M) return { kind: 'good', accuracy, color: Colors.NEW_PRIMARY, label }
  if (accuracy < POOR_ACCURACY_M) return { kind: 'fair', accuracy, color: Colors.LIGHT_AMBER, label }
  return { kind: 'poor', accuracy, color: Colors.LIGHT_RED, label }
}

export default useGpsStatus
