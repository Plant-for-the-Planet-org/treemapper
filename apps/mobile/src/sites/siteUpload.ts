import store from 'src/store/index'
import { createNewSite } from 'src/api/api.fetch'
import { appRealm } from 'src/db/RealmProvider'
import { RealmSchema } from 'src/types/enum/db.enum'
import { getWaitingSite, markSiteUploaded, ownWaitingSites, setSiteError, siteUploadBody, StoredSite } from './waitingSites'

export type SiteUploadResult =
  | { ok: true }
  /** `refused`: the server read the site and said no, so trying again right away is useless. */
  | { ok: false; refused: boolean; reason: string }

const currentUserId = () => store.getState().userState.id || ''

const OFFLINE = 'Could not reach the server.'

const send = async (site: StoredSite): Promise<SiteUploadResult> => {
  const { response, success, status } = await createNewSite(site.project_id ?? '', siteUploadBody(site))
  if (success && response?.data?.uid === site.id) return { ok: true }
  // The sites service answers some failures with HTTP 200 and the real code in the
  // body. customFetch reports a network failure as 500.
  const code = success ? response?.statusCode ?? 500 : status
  const refused = code >= 400 && code < 500 && ![401, 408, 429].includes(code)
  const message = Array.isArray(response?.message) ? response.message.join(', ') : response?.message
  return { ok: false, refused, reason: (refused && message) || OFFLINE }
}

const run = async (siteId: string): Promise<SiteUploadResult> => {
  const site = getWaitingSite(appRealm, siteId)
  if (!site) return { ok: true }
  if (site.user_id && site.user_id !== currentUserId()) {
    return { ok: false, refused: true, reason: 'This site was drawn by another person. They have to sign in to upload it.' }
  }
  let result: SiteUploadResult
  try {
    result = await send(site)
  } catch {
    result = { ok: false, refused: false, reason: OFFLINE }
  }
  if (result.ok === true) markSiteUploaded(appRealm, siteId)
  else setSiteError(appRealm, siteId, result.reason)
  return result
}

// The form, the sync and a patrol can all ask for the same site.
const inFlight = new Map<string, Promise<SiteUploadResult>>()

export const uploadSite = (siteId: string): Promise<SiteUploadResult> => {
  const running = inFlight.get(siteId)
  if (running) return running
  const job = run(siteId).finally(() => inFlight.delete(siteId))
  inFlight.set(siteId, job)
  return job
}

/**
 * Sends every site this person drew offline. Runs before the records, because the
 * server refuses a record in a site it does not know. A refused site is tried
 * again each time: an admin may have given the right in between.
 */
export const uploadWaitingSites = async () => {
  const ids: string[] = ownWaitingSites(appRealm.objects(RealmSchema.ProjectSite), currentUserId())
    .map((site: StoredSite) => site.id)
  let uploaded = 0
  for (const id of ids) {
    if ((await uploadSite(id)).ok) uploaded++
  }
  return { uploaded, failed: ids.length - uploaded }
}
