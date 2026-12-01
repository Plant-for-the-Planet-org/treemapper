import * as Application from 'expo-application'
import { Platform } from 'react-native'
import { appRealm } from 'src/db/RealmProvider'
import { RealmSchema } from 'src/types/enum/db.enum'
import { uploadPatrol } from 'src/api/api.fetch'
import { uploadPlotImageDetailed } from 'src/utils/helpers/monitoringPlotHelper/monitoringPlotSyncHelper'
import { getPatrolData, PatrolData } from './patrolStore'

export type PatrolSyncResult = { ok: true } | { ok: false; reason: string }

const PATROL_PHOTO_FOLDER = 'patrol'

// Only one sync per patrol at a time: the detail screen and the list can both
// start one, and two in flight would upload the same photos twice.
const inFlight = new Map<string, Promise<PatrolSyncResult>>()

const setStatus = (patrolId: string, patch: Partial<Pick<PatrolData, 'sync_status' | 'sync_error' | 'server_uid'>>) => {
  const row: any = appRealm.objectForPrimaryKey(RealmSchema.Patrol, patrolId)
  if (!row) return
  appRealm.write(() => Object.assign(row, patch))
}

const setPhotoRemoteName = (patrolId: string, photoId: string, name: string) => {
  const row: any = appRealm.objectForPrimaryKey(RealmSchema.Patrol, patrolId)
  const photo = row?.photos.find((p: any) => p.photo_id === photoId)
  if (!photo) return
  appRealm.write(() => {
    photo.remote_name = name
  })
}

/**
 * The upload body. Optional fields are left out rather than sent as null:
 * customFetch's JSON replacer turns every null into {}, which the server's
 * validation would reject.
 */
const buildPayload = (p: PatrolData) => {
  const body: Record<string, unknown> = {
    clientId: p.patrol_id,
    startedAt: new Date(p.started_at).toISOString(),
    endedAt: new Date(p.ended_at || p.started_at).toISOString(),
    points: p.points.map((pt) => [pt.lon, pt.lat, pt.t, pt.acc]),
    photos: p.photos.map((ph) => {
      const photo: Record<string, unknown> = {
        clientId: ph.photo_id,
        image: ph.remote_name,
        takenAt: new Date(ph.taken_at).toISOString(),
      }
      if (ph.note) photo.note = ph.note
      if (ph.lat || ph.lon) {
        photo.latitude = ph.lat
        photo.longitude = ph.lon
      }
      return photo
    }),
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
  }
  if (p.site_id) body.siteUid = p.site_id
  if (p.notes.trim()) body.notes = p.notes.trim()
  if (Application.nativeApplicationVersion) body.appVersion = Application.nativeApplicationVersion
  return body
}

const runSync = async (patrolId: string): Promise<PatrolSyncResult> => {
  const p = getPatrolData(patrolId)
  if (!p) return { ok: false, reason: 'Patrol not found on this phone.' }
  if (p.status !== 'COMPLETED') return { ok: false, reason: 'End the patrol before uploading it.' }
  if (p.sync_status === 'SYNCED') return { ok: true }
  if (!p.project_id) return { ok: false, reason: 'This patrol has no project.' }

  // Photos first. Each one that reaches storage is stamped straight away, so a
  // sync that fails halfway does not upload it again next time.
  for (const ph of p.photos) {
    if (ph.remote_name) continue
    const attempt = await uploadPlotImageDetailed(ph.local_uri, PATROL_PHOTO_FOLDER)
    if (!attempt.filename) {
      const reason = attempt.reason || 'A photo could not be uploaded.'
      setStatus(patrolId, { sync_status: 'FAILED', sync_error: reason })
      return { ok: false, reason }
    }
    setPhotoRemoteName(patrolId, ph.photo_id, attempt.filename)
    ph.remote_name = attempt.filename
  }

  const { success, status, response } = await uploadPatrol(p.project_id, buildPayload(p))
  if (success && response?.data?.uid) {
    setStatus(patrolId, { sync_status: 'SYNCED', sync_error: '', server_uid: response.data.uid })
    return { ok: true }
  }

  // customFetch reports a network failure as 500, so only a real 4xx means the
  // server read the patrol and refused it.
  const message = Array.isArray(response?.message) ? response.message.join(', ') : response?.message
  const reason =
    status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429
      ? `The server did not accept this patrol (error ${status})${message ? `: ${message}` : '.'}`
      : 'Could not reach the server. Try again when you are online.'
  setStatus(patrolId, { sync_status: 'FAILED', sync_error: reason })
  return { ok: false, reason }
}

export const syncPatrol = (patrolId: string): Promise<PatrolSyncResult> => {
  const running = inFlight.get(patrolId)
  if (running) return running
  const job = runSync(patrolId)
    .catch((e: any): PatrolSyncResult => {
      const reason = e?.message || 'Upload failed.'
      setStatus(patrolId, { sync_status: 'FAILED', sync_error: reason })
      return { ok: false, reason }
    })
    .finally(() => inFlight.delete(patrolId))
  inFlight.set(patrolId, job)
  return job
}

/**
 * Every ended patrol that is not on the server yet, one after another.
 *
 * This is the only way a patrol uploads: the "Upload patrols" button on the
 * Patrols screen calls it. Ending a patrol only saves it on the phone, and the
 * main app sync does not touch patrols.
 */
export const syncPendingPatrols = async (
  onProgress?: (done: number, total: number) => void,
) => {
  const ids: string[] = appRealm
    .objects(RealmSchema.Patrol)
    .filtered('status == "COMPLETED" AND sync_status != "SYNCED"')
    .map((r: any) => r.patrol_id)
  let synced = 0
  let failed = 0
  onProgress?.(0, ids.length)
  for (const id of ids) {
    const r = await syncPatrol(id)
    if (r.ok) synced++
    else failed++
    onProgress?.(synced + failed, ids.length)
  }
  return { synced, failed, total: ids.length }
}
