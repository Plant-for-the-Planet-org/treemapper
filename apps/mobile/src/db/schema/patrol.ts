import { ObjectSchema } from 'realm'
import { RealmSchema } from 'src/types/enum/db.enum'

/**
 * A patrol: a walk recorded on this phone, with its GPS track and the photos
 * taken on the way. Phase 1 keeps it simple on purpose: no plans, checkpoints,
 * team members or integrity checks.
 *
 * Points and photos are embedded, not separate collections. A patrol is always
 * read, uploaded and deleted as a whole, and the background location task only
 * ever appends to the one active patrol.
 */
export const Patrol: ObjectSchema = {
  name: RealmSchema.Patrol,
  primaryKey: 'patrol_id',
  properties: {
    patrol_id: 'string',
    // Who recorded it. Patrols stay on the phone after a logout, and on a shared
    // phone the next person must not upload them under their own name.
    user_id: { type: 'string', default: '' },
    project_id: { type: 'string', default: '' },
    project_name: { type: 'string', default: '' },
    // Optional. Empty when the patrol was not recorded for a site.
    site_id: { type: 'string', default: '' },
    site_name: { type: 'string', default: '' },
    // ACTIVE while recording, COMPLETED once ended. Only one patrol is ever
    // ACTIVE; the location task writes to it.
    status: { type: 'string', default: 'ACTIVE' },
    // NOT_SYNCED | SYNCED | FAILED. A FAILED patrol keeps its reason in
    // sync_error and is retried by hand or on the next sync.
    sync_status: { type: 'string', default: 'NOT_SYNCED' },
    sync_error: { type: 'string', default: '' },
    server_uid: { type: 'string', default: '' },
    started_at: { type: 'double', default: 0 },
    ended_at: { type: 'double', default: 0 },
    // Metres along the kept points, summed as they arrive.
    distance_m: { type: 'double', default: 0 },
    notes: { type: 'string', default: '' },
    points: `${RealmSchema.PatrolPoint}[]`,
    photos: `${RealmSchema.PatrolPhoto}[]`,
  },
}

export const PatrolPoint: ObjectSchema = {
  name: RealmSchema.PatrolPoint,
  embedded: true,
  properties: {
    lat: 'double',
    lon: 'double',
    // Fix time, epoch ms (from the OS, not when it reached JS).
    t: 'double',
    // Horizontal accuracy in metres, -1 if the OS gave none.
    acc: { type: 'double', default: -1 },
  },
}

export const PatrolPhoto: ObjectSchema = {
  name: RealmSchema.PatrolPhoto,
  embedded: true,
  properties: {
    photo_id: 'string',
    local_uri: { type: 'string', default: '' },
    // Filename from the presigned upload. Empty until the photo reaches storage,
    // so a retried sync never uploads the same photo twice.
    remote_name: { type: 'string', default: '' },
    note: { type: 'string', default: '' },
    lat: { type: 'double', default: 0 },
    lon: { type: 'double', default: 0 },
    taken_at: { type: 'double', default: 0 },
  },
}
