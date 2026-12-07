import { POOR_ACCURACY_M } from './constants'
import { distanceMeters } from './geo'
import { median, roundAccuracy } from './provenance'
import type { CornerFix } from './provenance'

/**
 * Position averaging: many readings taken standing still, combined into one
 * point with its own accuracy.
 *
 * What it can and cannot do. A phone's error has a jumpy part (the dot
 * hopping around) and a steady part (a constant pull from canopy, buildings or
 * the atmosphere). Averaging removes much of the first and none of the second.
 * So the honest promise is a steadier point, not a dramatically better one,
 * and the accuracy reported below is built to stay on the cautious side:
 *
 * - Each reading is weighted by 1 / accuracy^2, so a 4 m reading counts far
 *   more than a 20 m one. Readings at or over the poor-accuracy line are left
 *   out entirely.
 * - Consecutive readings are not independent: the error drifts slowly, so 30
 *   readings in 30 seconds are worth a handful of truly separate ones. The
 *   combined error is scaled as though only one reading per CORRELATION_S
 *   seconds were independent.
 * - It never claims better than the actual scatter of the readings around the
 *   average, and never better than FLOOR_M, which is about the best a phone
 *   receiver can do.
 *
 * Pure: no store, no clock, no native module.
 */

export interface AveragingSample {
  lng: number
  lat: number
  accuracy: number | null
  timestamp: number
  mocked: boolean
}

export interface AveragedPosition {
  // GeoJSON order: [longitude, latitude].
  coords: [number, number]
  accuracy: number
  // Readings used, and readings left out as too weak.
  readings: number
  skipped: number
  durationS: number
  mocked: boolean
  // The readings are spread much wider than the phone's own estimate allows,
  // which almost always means the person is walking rather than standing.
  moving: boolean
}

const CORRELATION_S = 10
const FLOOR_M = 1
const MOVING_MIN_SPREAD_M = 3
const MOVING_MIN_READINGS = 5

const isUsable = (s: AveragingSample) =>
  Number.isFinite(s.lat) &&
  Number.isFinite(s.lng) &&
  s.accuracy !== null &&
  Number.isFinite(s.accuracy) &&
  s.accuracy > 0 &&
  s.accuracy < POOR_ACCURACY_M

export const averagePosition = (samples: AveragingSample[]): AveragedPosition | null => {
  const usable = samples.filter(isUsable)
  if (usable.length === 0) return null

  // Unwrap longitudes around the first reading, so a point on the antimeridian
  // averages +179.99 and -179.99 to 180 rather than to 0.
  const refLng = usable[0].lng
  const unwrap = (lng: number) => (lng - refLng > 180 ? lng - 360 : lng - refLng < -180 ? lng + 360 : lng)

  let sumW = 0
  let sumLat = 0
  let sumLng = 0
  for (const s of usable) {
    const w = 1 / (s.accuracy! * s.accuracy!)
    sumW += w
    sumLat += w * s.lat
    sumLng += w * unwrap(s.lng)
  }
  const lat = sumLat / sumW
  let lng = sumLng / sumW
  if (lng > 180) lng -= 360
  if (lng < -180) lng += 360

  const times = usable.map(s => s.timestamp)
  const durationS = Math.max(0, (Math.max(...times) - Math.min(...times)) / 1000)
  const independent = Math.min(usable.length, 1 + durationS / CORRELATION_S)

  // 1 / sqrt(sumW) is the combined error if every reading were independent
  // (sigma / sqrt(n) for n equal readings). Rescale it to `independent`.
  const modelM = (1 / Math.sqrt(sumW)) * Math.sqrt(usable.length / independent)

  let sumWd2 = 0
  for (const s of usable) {
    const d = distanceMeters(lat, lng, s.lat, s.lng)
    sumWd2 += (d * d) / (s.accuracy! * s.accuracy!)
  }
  const spreadM = Math.sqrt(sumWd2 / sumW)
  const scatterM = spreadM / Math.sqrt(independent)

  const typicalM = median(usable.map(s => s.accuracy!)) ?? 0
  return {
    coords: [lng, lat],
    accuracy: Math.max(FLOOR_M, modelM, scatterM),
    readings: usable.length,
    skipped: samples.length - usable.length,
    durationS,
    mocked: usable.some(s => s.mocked),
    moving: usable.length >= MOVING_MIN_READINGS && spreadM > Math.max(MOVING_MIN_SPREAD_M, typicalM),
  }
}

// An averaged position as a corner or crosshair point, for the screens that
// commit the point the moment the sheet's "Use this point" is tapped
// (boundary, site and plot centre), rather than moving a pin first.
export const averagedFix = (result: AveragedPosition): CornerFix => ({
  source: 'average',
  accuracy: roundAccuracy(result.accuracy),
  mocked: result.mocked,
  readings: result.readings,
  skipped: result.skipped,
})
