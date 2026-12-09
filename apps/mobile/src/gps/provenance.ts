/**
 * Where a saved location came from, and how good it was.
 *
 * Once stored, a point measured by the phone at 3 m, one measured at 80 m and
 * one tapped on the map are the same two numbers. This is written at the moment
 * the person confirms the location, so the difference survives.
 *
 * It is stored twice on purpose, for two readers:
 *
 * - `meta_data.app.location`: the structured record, numbers not words. It
 *   syncs inside the intervention's `metadata.app`, which every server version
 *   already accepts, so nothing breaks against a server that predates it.
 * - Private metadata entries ("GPS Source", "GPS Accuracy", ...): the same
 *   facts as readable words, beside the Garmin entries that use the same
 *   labels (see garminMetaData.ts). The review screen's metadata card lists
 *   them; the web dashboard shows public metadata only, so they reach it only
 *   through the synced data and exports.
 *
 * Per-tree accuracy goes in the tree's own `location_accuracy` instead, and
 * reaches the server's `tree.accuracy` through `metadata.app.locationAccuracy`
 * (see syncHelper).
 */

// gps: the phone's own reading, used as is.
// average: several phone readings averaged while standing still.
// map: placed by hand (a tap, or the crosshair away from the GPS position).
// garmin: from a Garmin device.
// walk: a boundary walked with the phone.
// mixed: a boundary whose corners came from more than one of the above.
export type LocationSource = 'gps' | 'average' | 'map' | 'garmin' | 'walk' | 'mixed'

export interface LocationProvenance {
  source: LocationSource
  // Metres, the phone's own estimate. Null whenever the phone did not measure
  // the point (a tapped pin, a Garmin fix), because a radius describing some
  // other position would be worse than none. For a boundary, the median over
  // the corners or track points the phone measured.
  accuracy: number | null
  // Boundaries only: the worst of those.
  worstAccuracy?: number | null
  // Averaged points: readings used.
  readings?: number
  // Averaged points and walked boundaries: readings left out as too weak.
  skipped?: number
  // Android only: a reading came from a mock location provider (a fake GPS app
  // or a developer tool).
  mocked?: boolean
  // False when the user has turned precise location off for the app.
  precise?: boolean
  capturedAt: number
}

export interface LocationMetaEntry {
  label: string
  value: string
  visibility: 'private'
}

export const SOURCE_META_LABEL = 'GPS Source'

// Every label the phone side writes. Cleared before a new set is written, so a
// point re-captured by tap does not keep the accuracy of the reading before it.
export const PHONE_META_LABELS = [
  'GPS Accuracy',
  'GPS Readings',
  'GPS Points Skipped',
  'Mock Location',
  'Precise Location',
]

// Written by garminMetaData.ts.
export const GARMIN_META_LABELS = ['GPS Quality']

// Everything a location capture may have left behind. A single point clears
// all of it, because only the source actually used may describe the point.
export const ALL_LOCATION_META_LABELS = [SOURCE_META_LABEL, ...PHONE_META_LABELS, ...GARMIN_META_LABELS]

export const roundAccuracy = (metres: number) => Math.round(metres * 10) / 10

// What a person reads: whole metres, never "±0 m".
export const formatAccuracy = (metres: number) => `±${Math.max(1, Math.round(metres))} m`

// A stored accuracy is a string in Realm and anything at all once it has been
// through JSON. Zero and below mean "unknown": no receiver reports a perfect
// fix, and older builds wrote 0 when they had no reading at all.
export const parseAccuracy = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null
}

export const readLocationProvenance = (metaData: string | null | undefined): LocationProvenance | null => {
  try {
    const location = JSON.parse(metaData || '{}')?.app?.location
    return location && typeof location === 'object' && typeof location.source === 'string' ? location : null
  } catch {
    return null
  }
}

// No commas inside a name: a boundary lists its sources joined by ", " (see
// summarizeCornerFixes), and "Phone GPS, averaged" read as two sources there.
const SOURCE_NAMES: Record<Exclude<LocationSource, 'mixed' | 'garmin'>, string> = {
  gps: 'Phone GPS',
  average: 'Phone GPS (averaged)',
  map: 'Placed on map',
  walk: 'Phone GPS, walked',
}

const entry = (label: string, value: string): LocationMetaEntry => ({ label, value, visibility: 'private' })

/**
 * The private entries for a provenance record.
 *
 * `sourceName` overrides the source wording. Garmin and mixed boundaries need
 * it, because only the caller knows the device name and which sources were
 * mixed.
 */
export const locationMetaEntries = (p: LocationProvenance, sourceName?: string): LocationMetaEntry[] => {
  const entries: LocationMetaEntry[] = []
  const name = sourceName ?? (p.source in SOURCE_NAMES ? SOURCE_NAMES[p.source as keyof typeof SOURCE_NAMES] : '')
  if (name) entries.push(entry(SOURCE_META_LABEL, name))
  if (p.accuracy != null) {
    const worst = p.worstAccuracy != null && Math.round(p.worstAccuracy) > Math.round(p.accuracy)
      ? ` (worst ${formatAccuracy(p.worstAccuracy)})`
      : ''
    entries.push(entry('GPS Accuracy', formatAccuracy(p.accuracy) + worst))
  }
  if (p.readings) entries.push(entry('GPS Readings', String(p.readings)))
  if (p.source === 'walk' && p.skipped) entries.push(entry('GPS Points Skipped', String(p.skipped)))
  if (p.mocked) entries.push(entry('Mock Location', 'Yes'))
  if (p.precise === false) entries.push(entry('Precise Location', 'Off'))
  return entries
}

export const median = (values: number[]): number | null => {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

// How one boundary corner (or a single crosshair point) was measured.
// `source` is 'gps' only when the phone measured the point itself; a point
// placed away from the blue dot is 'map', and the phone's accuracy says
// nothing about it. 'average' is the phone too, from the Average sheet.
export interface CornerFix {
  source: 'gps' | 'average' | 'map' | 'garmin'
  accuracy: number | null
  mocked: boolean
  garminDevice?: string | null
  // 'average' only: readings used, and weak ones left out.
  readings?: number
  skipped?: number
}

export interface CornerSummary {
  provenance: LocationProvenance
  // The source in words, naming every kind of corner used.
  sourceName: string
  usedGarmin: boolean
}

/**
 * One record for a shape built from corners. Corners with no fix (restored
 * from a draft, which keeps only positions) are left out, and with none known
 * there is nothing honest to say, so the result is null. The accuracy is the
 * median over the corners the phone measured (plain or averaged), with the
 * worst kept beside it.
 */
export const summarizeCornerFixes = (
  fixes: (CornerFix | null)[],
  precise: boolean,
  now: number,
): CornerSummary | null => {
  const known = fixes.filter((f): f is CornerFix => f !== null)
  if (known.length === 0) return null
  const sources = new Set(known.map(f => f.source))
  const garmin = known.find(f => f.source === 'garmin')
  const gpsAccuracies = known
    .filter(f => (f.source === 'gps' || f.source === 'average') && f.accuracy !== null)
    .map(f => f.accuracy as number)
  const averaged = known.filter(f => f.source === 'average').length
  const sourceName = [
    sources.has('gps') ? SOURCE_NAMES.gps : '',
    // Says how many, since a boundary averaged at one corner of eight is not
    // the same claim as one averaged at all of them.
    averaged > 0
      ? averaged === known.length
        ? SOURCE_NAMES.average
        : `Phone GPS (averaged at ${averaged} of ${known.length} corners)`
      : '',
    sources.has('map') ? SOURCE_NAMES.map : '',
    garmin ? (garmin.garminDevice ? `Garmin ${garmin.garminDevice}` : 'Garmin') : '',
  ].filter(Boolean).join(', ')
  return {
    provenance: {
      source: sources.size === 1 ? [...sources][0] : 'mixed',
      accuracy: median(gpsAccuracies),
      worstAccuracy: gpsAccuracies.length ? Math.max(...gpsAccuracies) : null,
      mocked: known.some(f => f.mocked),
      precise,
      capturedAt: now,
    },
    sourceName,
    usedGarmin: Boolean(garmin),
  }
}
