import { POOR_ACCURACY_M } from './constants'
import { distanceMeters } from './geo'

/**
 * "Is the person standing at this tree?", asked of two uncertain positions.
 *
 * A fixed 20 m test treats both positions as exact. They are not: the phone's
 * reading has its own error, and so does the tree's recorded point. Someone
 * standing at the tree with a ±15 m reading is often measured 25-30 m away
 * from it, and was told they were somewhere else.
 *
 * So the allowance grows with the two errors, combined as independent errors
 * (square root of the sum of squares) and capped at the poor-accuracy line, so
 * a loose old record cannot wave everything through. And when the phone's own
 * reading is too weak or too old to say anything, the answer is "unsure", not
 * "far": the app should say it cannot tell, rather than tell the person they
 * are in the wrong place.
 */

export type ProximityVerdict = 'near' | 'far' | 'unsure'

export interface ProximityResult {
  verdict: ProximityVerdict
  // Metres between the phone and the tree, when the phone has a position.
  distanceM: number | null
  // The range used, after allowing for both errors.
  allowedM: number
  // The phone's accuracy the verdict rests on, in metres.
  phoneAccuracyM: number | null
}

export interface ProximityInput {
  phone: { lat: number; lng: number; accuracy: number; isStale: boolean }
  target: { lat: number; lng: number; accuracy: number | null }
  rangeM: number
}

export const judgeProximity = ({ phone, target, rangeM }: ProximityInput): ProximityResult => {
  const hasPosition = Number.isFinite(phone.lat) && Number.isFinite(phone.lng) && !(phone.lat === 0 && phone.lng === 0)
  const distanceM = hasPosition ? distanceMeters(phone.lat, phone.lng, target.lat, target.lng) : null
  const phoneAccuracyM = phone.accuracy > 0 ? phone.accuracy : null
  if (distanceM === null || phone.isStale || phoneAccuracyM === null || phoneAccuracyM >= POOR_ACCURACY_M) {
    return { verdict: 'unsure', distanceM, allowedM: rangeM, phoneAccuracyM }
  }
  const targetAccuracyM = target.accuracy !== null && target.accuracy > 0 ? target.accuracy : 0
  const allowanceM = Math.min(POOR_ACCURACY_M, Math.sqrt(phoneAccuracyM ** 2 + targetAccuracyM ** 2))
  const allowedM = rangeM + allowanceM
  return { verdict: distanceM <= allowedM ? 'near' : 'far', distanceM, allowedM, phoneAccuracyM }
}
