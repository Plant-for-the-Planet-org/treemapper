import type { Realm } from '@realm/react'
import { v4 as uuid } from 'uuid'
import { RealmSchema } from 'src/types/enum/db.enum'
import { ProjectInterface } from 'src/types/interface/app.interface'

/**
 * Sites drawn on this phone that the server does not have yet.
 *
 * The phone picks the id, and the server saves the site under it. So the id never
 * changes, what is recorded in the site can use it right away, and sending the
 * same site twice saves it once.
 */
export interface StoredSite {
  id: string
  name: string
  status?: string | null
  geometry: string
  /** True until the server has it. Empty on every site that came from the server. */
  not_uploaded?: boolean | null
  /** Why the last try failed, for the person to read. */
  sync_error?: string | null
  project_id?: string | null
  /** Who drew it. Only this person sees and uploads it. */
  user_id?: string | null
  /** JSON, how the corners were measured. */
  metadata?: string | null
}

export interface NewSite {
  projectId: string
  userId: string
  name: string
  status: string
  location: object
  metadata?: object
}

const WAITING = 'not_uploaded == true'

// The server accepts exactly this shape: see clientId in its CreateSiteDto.
const newSiteId = () => `site_${uuid().replace(/-/g, '').slice(0, 24)}`

/** The waiting sites of this person, plus any saved while the phone did not know who it was. */
export const ownWaitingSites = (rows: any, userId: string) =>
  rows.filtered(`${WAITING} AND (user_id == "" OR user_id == $0)`, userId)

export const getWaitingSite = (realm: Realm, siteId?: string | null): StoredSite | null => {
  if (!siteId) return null
  const row = realm.objectForPrimaryKey<StoredSite>(RealmSchema.ProjectSite, siteId)
  return row?.not_uploaded ? row : null
}

/** Saves the site on the phone, in the project's own list. Returns its id. */
export const saveWaitingSite = (realm: Realm, site: NewSite): string => {
  const id = newSiteId()
  realm.write(() => {
    const project = realm.objectForPrimaryKey<ProjectInterface>(RealmSchema.Projects, site.projectId)
    if (!project) throw new Error('Project not found on this phone')
    project.sites.push(realm.create<any>(RealmSchema.ProjectSite, {
      id,
      name: site.name,
      status: site.status,
      geometry: JSON.stringify(site.location),
      not_uploaded: true,
      project_id: site.projectId,
      user_id: site.userId,
      metadata: site.metadata ? JSON.stringify(site.metadata) : null,
    }))
  })
  return id
}

export const siteUploadBody = (site: StoredSite) => {
  const body: Record<string, unknown> = {
    clientId: site.id,
    name: site.name,
    status: site.status,
    location: JSON.parse(site.geometry),
  }
  if (site.metadata) body.metadata = JSON.parse(site.metadata)
  return body
}

const update = (realm: Realm, siteId: string, patch: Partial<StoredSite>) => {
  // Looked up again: a refresh or a delete can come in between.
  const row = realm.objectForPrimaryKey<StoredSite>(RealmSchema.ProjectSite, siteId)
  if (row) realm.write(() => Object.assign(row, patch))
}

export const markSiteUploaded = (realm: Realm, siteId: string) =>
  update(realm, siteId, { not_uploaded: null, sync_error: null })

export const setSiteError = (realm: Realm, siteId: string, reason: string) =>
  update(realm, siteId, { sync_error: reason })

const recordsIn = (realm: Realm, siteId: string) => [
  ...realm.objects<any>(RealmSchema.Intervention).filtered('site_id == $0', siteId),
  ...realm.objects<any>(RealmSchema.Patrol).filtered('site_id == $0', siteId),
]

export const countRecordsInSite = (realm: Realm, siteId: string) => recordsIn(realm, siteId).length

/** Deletes a site the server does not have. What was recorded in it stays, without a site. */
export const deleteWaitingSite = (realm: Realm, siteId: string) => {
  const site = getWaitingSite(realm, siteId)
  if (!site) return
  realm.write(() => {
    recordsIn(realm, siteId).forEach((record) => {
      record.site_id = ''
      record.site_name = ''
      if (record.entire_site) record.entire_site = false
    })
    realm.delete(site)
  })
}

/** For a project refresh: the sites to keep in the list although the server does not know them. */
export const waitingSitesOfProject = (
  realm: Realm,
  projectId: string,
  userId: string,
  onServer: Set<string>,
): StoredSite[] =>
  [...ownWaitingSites(realm.objects(RealmSchema.ProjectSite), userId).filtered('project_id == $0', projectId)]
    .filter((site) => !onServer.has(site.id))

/**
 * Whether the server would let this person add a site. An unknown role (the list
 * came from an older server) counts as yes: the server decides.
 */
export const canAddSite = (project?: Pick<ProjectInterface, 'role' | 'extra_permissions'> | null) =>
  !project?.role
  || project.role === 'owner'
  || project.role === 'admin'
  || [...(project.extra_permissions ?? [])].includes('add_site')
