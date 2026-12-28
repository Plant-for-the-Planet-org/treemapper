import { v4 as uuid } from 'uuid'
import * as Location from 'expo-location'
import { appRealm } from 'src/db/RealmProvider'
import { RealmSchema } from 'src/types/enum/db.enum'
import { File } from 'expo-file-system'
import { copyImageAndGetData, updateFilePath } from 'src/utils/helpers/fileSystemHelper'
import { shareJSONFile } from 'src/utils/helpers/fileManagementHelper'
import { freshGarminFix, MAX_ACCURACY_M, patrolEndTime } from './patrolTracking'

/** Plain copies of the Realm rows, safe to hold across awaits. */
export interface PatrolPointData { lat: number; lon: number; t: number; acc: number }
export interface PatrolPhotoData {
  photo_id: string
  local_uri: string
  remote_name: string
  note: string
  lat: number
  lon: number
  taken_at: number
}
export interface PatrolData {
  patrol_id: string
  project_id: string
  project_name: string
  site_id: string
  site_name: string
  status: 'ACTIVE' | 'COMPLETED'
  sync_status: 'NOT_SYNCED' | 'SYNCED' | 'FAILED'
  sync_error: string
  server_uid: string
  started_at: number
  ended_at: number
  distance_m: number
  notes: string
  points: PatrolPointData[]
  photos: PatrolPhotoData[]
}

const getRow = (patrolId: string): any =>
  appRealm.objectForPrimaryKey(RealmSchema.Patrol, patrolId)

export const toPatrolData = (row: any): PatrolData => ({
  patrol_id: row.patrol_id,
  project_id: row.project_id,
  project_name: row.project_name,
  site_id: row.site_id,
  site_name: row.site_name,
  status: row.status,
  sync_status: row.sync_status,
  sync_error: row.sync_error,
  server_uid: row.server_uid,
  started_at: row.started_at,
  ended_at: row.ended_at,
  distance_m: row.distance_m,
  notes: row.notes,
  points: row.points.map((p: any) => ({ lat: p.lat, lon: p.lon, t: p.t, acc: p.acc })),
  photos: row.photos.map((p: any) => ({
    photo_id: p.photo_id,
    local_uri: p.local_uri,
    remote_name: p.remote_name,
    note: p.note,
    lat: p.lat,
    lon: p.lon,
    taken_at: p.taken_at,
  })),
})

export const getPatrolData = (patrolId: string): PatrolData | null => {
  const row = getRow(patrolId)
  return row ? toPatrolData(row) : null
}

export const getActivePatrolId = (): string | null => {
  const row: any = appRealm
    .objects(RealmSchema.Patrol)
    .filtered('status == "ACTIVE"')
    .sorted('started_at', true)[0]
  return row?.patrol_id ?? null
}

/** The patrols that belong to this person, plus any with no owner saved. */
export const ownPatrols = (rows: any, userId: string) =>
  userId ? rows.filtered('user_id == "" OR user_id == $0', userId) : rows

export const createPatrol = (args: {
  userId?: string
  projectId: string
  projectName: string
  siteId?: string
  siteName?: string
}): string => {
  const patrolId = uuid()
  appRealm.write(() => {
    appRealm.create(RealmSchema.Patrol, {
      patrol_id: patrolId,
      user_id: args.userId ?? '',
      project_id: args.projectId,
      project_name: args.projectName,
      site_id: args.siteId ?? '',
      site_name: args.siteName ?? '',
      status: 'ACTIVE',
      sync_status: 'NOT_SYNCED',
      started_at: Date.now(),
      points: [],
      photos: [],
    })
  })
  return patrolId
}

export const endPatrol = (patrolId: string) => {
  const row = getRow(patrolId)
  if (!row || row.status !== 'ACTIVE') return
  appRealm.write(() => {
    row.status = 'COMPLETED'
    row.ended_at = patrolEndTime(row)
  })
}

export const updatePatrolNotes = (patrolId: string, notes: string) => {
  const row = getRow(patrolId)
  if (!row || row.sync_status === 'SYNCED') return
  appRealm.write(() => {
    row.notes = notes
  })
}

export const deletePatrol = (patrolId: string) => {
  const row = getRow(patrolId)
  if (!row) return
  const files: string[] = row.photos.map((p: any) => p.local_uri).filter(Boolean)
  appRealm.write(() => {
    appRealm.delete(row)
  })
  // The photos live in their own folder (copyImageAndGetData), so they are
  // removed with the patrol rather than left to fill the phone. Best effort:
  // a file that is already gone is not an error.
  for (const uri of files) {
    try {
      const file = new File(updateFilePath(uri))
      if (file.exists) file.delete()
    } catch {
      // Ignore: nothing left to clean.
    }
  }
}

/**
 * Where to pin a photo: a connected Garmin's position first, then the newest
 * track point if it is fresh, otherwise a new fix. The camera can take a while,
 * and the newest point may be 30 s old because fixes arrive in batches.
 */
export const locateForPhoto = async (patrolId: string): Promise<{ lat: number; lon: number }> => {
  const garmin = freshGarminFix()
  if (garmin) return { lat: garmin.lat, lon: garmin.lon }
  const row = getRow(patrolId)
  const last = row?.points?.length ? row.points[row.points.length - 1] : null
  if (last && Date.now() - last.t < 20_000) return { lat: last.lat, lon: last.lon }
  try {
    const fix = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
    ])
    if (fix && (fix.coords.accuracy ?? 0) <= MAX_ACCURACY_M * 2) {
      return { lat: fix.coords.latitude, lon: fix.coords.longitude }
    }
  } catch {
    // Fall through to the last known point.
  }
  return last ? { lat: last.lat, lon: last.lon } : { lat: 0, lon: 0 }
}

export const addPatrolPhoto = async (patrolId: string, cameraUri: string, note: string) => {
  const localUri = await copyImageAndGetData(cameraUri, `patrol-${patrolId}`, false)
  const where = await locateForPhoto(patrolId)
  const row = getRow(patrolId)
  if (!row) throw new Error('Patrol not found')
  appRealm.write(() => {
    row.photos.push({
      photo_id: uuid(),
      local_uri: localUri,
      note: note.trim(),
      lat: where.lat,
      lon: where.lon,
      taken_at: Date.now(),
    })
    // Saving takes a few seconds, so the patrol can be uploaded by now. The new
    // photo makes it worth sending again; the server keeps what it already has.
    if (row.sync_status !== 'NOT_SYNCED') row.sync_status = 'NOT_SYNCED'
  })
}

export const durationSeconds = (p: Pick<PatrolData, 'started_at' | 'ended_at'>, now = Date.now()) =>
  Math.max(0, Math.round(((p.ended_at || now) - p.started_at) / 1000))

export const formatDuration = (seconds: number) => {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

export const formatDateTime = (ms: number) =>
  ms
    ? `${new Date(ms).toLocaleDateString()} ${new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : '-'

export const formatDistance = (meters: number) =>
  meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`

/** The track and photo points as one GeoJSON FeatureCollection. */
export const patrolToGeoJSON = (p: PatrolData) => {
  const features: any[] = []
  if (p.points.length >= 2) {
    features.push({
      type: 'Feature',
      properties: {
        kind: 'track',
        patrolId: p.patrol_id,
        project: p.project_name,
        site: p.site_name || null,
        startedAt: new Date(p.started_at).toISOString(),
        endedAt: p.ended_at ? new Date(p.ended_at).toISOString() : null,
        durationSeconds: durationSeconds(p),
        distanceMeters: Math.round(p.distance_m),
        pointCount: p.points.length,
        notes: p.notes || null,
        // Same order as the coordinates, so a GIS tool can join them.
        times: p.points.map((pt) => new Date(pt.t).toISOString()),
      },
      geometry: { type: 'LineString', coordinates: p.points.map((pt) => [pt.lon, pt.lat]) },
    })
  }
  for (const ph of p.photos) {
    if (!ph.lat && !ph.lon) continue
    features.push({
      type: 'Feature',
      properties: {
        kind: 'photo',
        photoId: ph.photo_id,
        note: ph.note || null,
        takenAt: new Date(ph.taken_at).toISOString(),
      },
      geometry: { type: 'Point', coordinates: [ph.lon, ph.lat] },
    })
  }
  return { type: 'FeatureCollection', features }
}

export const sharePatrolGeoJSON = async (p: PatrolData) => {
  const day = new Date(p.started_at).toISOString().slice(0, 10)
  return shareJSONFile(`patrol-${day}-${p.patrol_id.slice(0, 8)}.geojson`, patrolToGeoJSON(p), {
    type: 'application/geo+json',
  } as any)
}
