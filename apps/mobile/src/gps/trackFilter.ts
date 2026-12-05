import { POOR_ACCURACY_M } from './constants'
import { distanceMeters } from './geo'

/**
 * Which GPS readings a walked line keeps.
 *
 * A phone held by someone walking produces three kinds of bad reading, and
 * each one damages a boundary differently:
 *
 * - **weak**: a reading worse than the poor-accuracy line. Under canopy these
 *   arrive 30-50 m off and put a spike in the boundary.
 * - **jitter**: a step shorter than the reading's own error. That is the dot
 *   wandering around someone who is standing still, and left in it draws a
 *   scribble that adds area nobody walked.
 * - **jump**: a step that would need an impossible speed. One bad reading
 *   between two good ones.
 *
 * Pure, so the same rules can be read and checked without a phone.
 */

export interface TrackFix {
  lng: number
  lat: number
  // Epoch ms. Absent on points that were not live readings: the starting
  // corner, or the last point of a route restored after a crash.
  timestamp?: number
  // Metres. Null or absent when the OS gave none.
  accuracy?: number | null
}

export type TrackVerdict = 'accept' | 'weak' | 'jitter' | 'jump' | 'old'

export interface TrackFilterOptions {
  maxAccuracyM: number
  minStepM: number
  maxSpeedMps: number
}

// Boundaries are walked, and a corner a few metres off is a corner in the wrong
// place, so the step and speed limits are much tighter than a patrol's.
// 10 m/s (36 km/h) still lets someone ride a motorbike along a road boundary.
export const BOUNDARY_TRACK_FILTER: TrackFilterOptions = {
  maxAccuracyM: POOR_ACCURACY_M,
  minStepM: 3,
  maxSpeedMps: 10,
}

export const judgeTrackFix = (
  last: TrackFix | null,
  next: TrackFix,
  options: TrackFilterOptions = BOUNDARY_TRACK_FILTER,
): TrackVerdict => {
  const accuracy = next.accuracy
  // A reading without an accuracy is kept, as the patrol filter does: dropping
  // it would stall the line on the few devices that never report one.
  if (accuracy != null && accuracy >= options.maxAccuracyM) return 'weak'
  if (!last) return 'accept'
  const bothTimed = last.timestamp != null && next.timestamp != null
  if (bothTimed && next.timestamp! <= last.timestamp!) return 'old'
  const step = distanceMeters(last.lat, last.lng, next.lat, next.lng)
  const minStep = Math.max(options.minStepM, accuracy && accuracy > 0 ? accuracy * 0.5 : 0)
  if (step < minStep) return 'jitter'
  if (bothTimed) {
    const seconds = (next.timestamp! - last.timestamp!) / 1000
    // The time since the last *kept* point keeps growing while readings are
    // refused, so someone who really did move fast is accepted again within a
    // few seconds rather than locked out for good.
    if (seconds > 0 && step / seconds > options.maxSpeedMps) return 'jump'
  }
  return 'accept'
}
