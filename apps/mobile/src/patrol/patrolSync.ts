import * as Application from 'expo-application'
import Bugsnag from '@bugsnag/expo'
import { File } from 'expo-file-system'
import { Platform } from 'react-native'
import { appRealm } from 'src/db/RealmProvider'
import { RealmSchema } from 'src/types/enum/db.enum'
import { uploadPatrol } from 'src/api/api.fetch'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { uploadPlotImageDetailed } from 'src/utils/helpers/monitoringPlotHelper/monitoringPlotSyncHelper'
import { updateFilePath } from 'src/utils/helpers/fileSystemHelper'
import { getPatrolData, ownPatrols, PatrolData } from './patrolStore'
import { getWaitingSite } from 'src/sites/waitingSites'
import { uploadSite } from 'src/sites/siteUpload'

export type PatrolSyncResult = { ok: true } | { ok: false; reason: string }

const PATROL_PHOTO_FOLDER = 'patrol'

// The web dashboard shows these as plain <img>, so only formats every browser
// can draw may leave the phone.
const WEB_SAFE_EXTENSIONS = ['jpg', 'jpeg', 'png']

/**
 * Hand back a JPEG or PNG for the photo. The camera writes JPEG now, but older
 * builds wrote HEIC on iOS, and those photos may still be waiting to upload.
 * Anything else is re-encoded to JPEG in the cache dir; the stored file is left
 * alone. The photo is at most ~1440x1920 (CameraView), so decoding it is cheap.
 */
const toWebSafeImage = async (localUri?: string): Promise<string | undefined> => {
  if (!localUri || /^https?:\/\//i.test(localUri)) return localUri
  const ext = (localUri.split('?')[0].split('.').pop() || '').toLowerCase()
  if (WEB_SAFE_EXTENSIONS.includes(ext)) return localUri
  const image = await ImageManipulator.manipulate(updateFilePath(localUri)).renderAsync()
  try {
    const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })
    return result.uri
  } finally {
    image.release()
  }
}

/** False only when the file is surely gone. If in doubt, the upload is tried. */
const photoFileExists = (localUri: string) => {
  if (!localUri) return false
  if (/^https?:\/\//i.test(localUri)) return true
  try {
    return new File(updateFilePath(localUri)).exists
  } catch {
    return true
  }
}

// Only one sync per patrol at a time: the home map, the details and the list
// can all start one, and two in flight would upload the same photos twice.
const inFlight = new Map<string, Promise<PatrolSyncResult>>()

export interface PatrolUploads {
  /** Patrols being sent right now. */
  ids: string[]
  /** Set while "upload all" runs. */
  batch: { done: number; total: number } | null
}

// Shared by every screen, so an upload started on one shows on the others.
let uploads: PatrolUploads = { ids: [], batch: null }
const uploadListeners = new Set<() => void>()
const setUploads = (patch: Partial<PatrolUploads>) => {
  uploads = { ...uploads, ...patch }
  uploadListeners.forEach((listener) => listener())
}
export const getPatrolUploads = () => uploads
export const subscribeToPatrolUploads = (listener: () => void) => {
  uploadListeners.add(listener)
  return () => {
    uploadListeners.delete(listener)
  }
}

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
    // A photo without a name never reached storage: its file is gone.
    photos: p.photos.filter((ph) => ph.remote_name).map((ph) => {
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

  // The server refuses a patrol in a site it does not know.
  if (getWaitingSite(appRealm, p.site_id)) {
    const site = await uploadSite(p.site_id)
    if (site.ok === false) {
      const reason = `Its site is not uploaded yet: ${site.reason}`
      setStatus(patrolId, { sync_status: 'FAILED', sync_error: reason })
      return { ok: false, reason }
    }
  }

  // Photos first. Each one that reaches storage is stamped straight away, so a
  // sync that fails halfway does not upload it again next time.
  for (const ph of p.photos) {
    if (ph.remote_name) continue
    if (!photoFileExists(ph.local_uri)) {
      // It can never upload, and it must not keep the route and the other
      // photos on this phone for ever.
      Bugsnag.notify(new Error('Patrol photo file is missing, uploading the patrol without it'))
      continue
    }
    let uploadUri: string | undefined
    try {
      uploadUri = await toWebSafeImage(ph.local_uri)
    } catch (error: any) {
      const reason = `A photo could not be converted to JPEG: ${error?.message || 'unknown error'}`
      setStatus(patrolId, { sync_status: 'FAILED', sync_error: reason })
      return { ok: false, reason }
    }
    const attempt = await uploadPlotImageDetailed(uploadUri, PATROL_PHOTO_FOLDER)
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
    // A photo or a note saved while this ran was not in it. Send those too,
    // rather than calling the patrol uploaded.
    const now = getPatrolData(patrolId)
    if (now && (now.notes !== p.notes || now.photos.some((ph) => !p.photos.some((sent) => sent.photo_id === ph.photo_id)))) {
      return runSync(patrolId)
    }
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
    .finally(() => {
      inFlight.delete(patrolId)
      setUploads({ ids: [...inFlight.keys()] })
    })
  inFlight.set(patrolId, job)
  setUploads({ ids: [...inFlight.keys()] })
  return job
}

let batchJob: ReturnType<typeof runBatch> | null = null

/**
 * Every ended patrol that is not on the server yet, one after another.
 *
 * Called by the patrol tile on the home map and by the Patrols screen. The
 * details screen sends a single one (syncPatrol). Nothing uploads by itself:
 * ending a patrol only saves it on the phone, and the main app sync does not
 * touch patrols.
 */
export const syncPendingPatrols = (userId: string) => {
  batchJob ??= runBatch(userId).finally(() => {
    batchJob = null
    setUploads({ batch: null })
  })
  return batchJob
}

const runBatch = async (userId: string) => {
  const ids: string[] = ownPatrols(appRealm.objects(RealmSchema.Patrol), userId)
    .filtered('status == "COMPLETED" AND sync_status != "SYNCED"')
    .map((r: any) => r.patrol_id)
  let synced = 0
  let failed = 0
  setUploads({ batch: { done: 0, total: ids.length } })
  for (const id of ids) {
    const r = await syncPatrol(id)
    if (r.ok) synced++
    else failed++
    setUploads({ batch: { done: synced + failed, total: ids.length } })
  }
  return { synced, failed, total: ids.length }
}
