import type { ApiMock } from '../api-mock'

import { ok } from '../helpers/envelope'
import { MAIN_PROJECT, USER } from './session'

// Made up on purpose. Never paste real API responses here: the repo is public.

type ReviewStatus = 'pending' | 'in_review' | 'approved' | 'rejected'

const OTHER_AUTHOR = 'E2E Field Worker'

interface QueueRowOptions {
  id: number
  hid: string
  type: string
  reviewStatus: ReviewStatus
  userName?: string
  description?: string
  totalTreeCount?: number
}

// One entry of `data.data` from `GET approval-board/projects/<uid>/queue`
// (`InterventionReviewSummary`, `getReviewQueue` in approval-board.service.ts).
// The board reads `data.data[]`, one level below the envelope's `data`.
export function queueRow({
  id,
  hid,
  type,
  reviewStatus,
  userName = OTHER_AUTHOR,
  description,
  totalTreeCount = 10,
}: QueueRowOptions) {
  return {
    interventionId: id,
    interventionUid: `inv_e2e_${hid.toLowerCase()}`,
    interventionHid: hid,
    interventionName: description,
    type,
    reviewStatus,
    submittedAt: '2026-03-10T09:00:00Z',
    userId: userName === OTHER_AUTHOR ? 2 : 1,
    userName,
    projectId: 1,
    projectName: MAIN_PROJECT.name,
    totalTreeCount,
    totalSampleTreeCount: 0,
    speciesCount: 1,
  }
}

export type QueueRow = ReturnType<typeof queueRow>

// One card per column, so a test can see where each status lands.
export const NEW_PLANTING = queueRow({
  id: 101,
  hid: 'E2EP01',
  type: 'multi-tree-registration',
  reviewStatus: 'pending',
  description: 'E2E hillside planting',
  totalTreeCount: 120,
})
// Submitted by the logged-in user, for the "Mine" filter.
export const IN_REVIEW_PLANTING = queueRow({
  id: 102,
  hid: 'E2ER02',
  type: 'single-tree-registration',
  reviewStatus: 'in_review',
  userName: USER.name,
  totalTreeCount: 1,
})
export const APPROVED_PLANTING = queueRow({
  id: 103,
  hid: 'E2EA03',
  type: 'enrichment-planting',
  reviewStatus: 'approved',
})
export const REJECTED_PLANTING = queueRow({
  id: 104,
  hid: 'E2EX04',
  type: 'fire-suppression',
  reviewStatus: 'rejected',
})

export const REVIEW_QUEUE = [
  NEW_PLANTING,
  IN_REVIEW_PLANTING,
  APPROVED_PLANTING,
  REJECTED_PLANTING,
]

// One entry of `data.data` from `GET approval-board/projects/<uid>/sites/queue`
// (`SiteReviewSummary`).
export function siteQueueRow({
  id,
  uid,
  name,
  reviewStatus,
}: {
  id: number
  uid: string
  name: string
  reviewStatus: ReviewStatus
}) {
  return {
    siteId: id,
    siteUid: uid,
    siteName: name,
    reviewStatus,
    userId: 2,
    userName: OTHER_AUTHOR,
    projectId: 1,
    projectName: MAIN_PROJECT.name,
  }
}

export type SiteQueueRow = ReturnType<typeof siteQueueRow>

export const NEW_SITE = siteQueueRow({
  id: 201,
  uid: 'site_e2e_new_plot',
  name: 'E2E New Plot',
  reviewStatus: 'pending',
})
export const IN_REVIEW_SITE = siteQueueRow({
  id: 202,
  uid: 'site_e2e_river_bank',
  name: 'E2E River Bank',
  reviewStatus: 'in_review',
})

export const SITE_QUEUE = [NEW_SITE, IN_REVIEW_SITE]

// One comment of `ReviewThreadResponse.comments`. The server sends no `type`.
export function commentRow({
  uid,
  author,
  authorRole,
  message,
}: {
  uid: string
  author: string
  authorRole: 'admin' | 'contributor'
  message: string
}) {
  return {
    id: 1,
    uid,
    author: { id: authorRole === 'admin' ? 1 : 2, displayName: author },
    authorRole,
    message,
    createdAt: '2026-03-11T09:00:00Z',
    updatedAt: '2026-03-11T09:00:00Z',
  }
}

export const FIELD_WORKER_COMMENT = commentRow({
  uid: 'rvcm_e2e_field',
  author: OTHER_AUTHOR,
  authorRole: 'contributor',
  message: 'E2E: planted along the contour lines.',
})

export const threadUid = (recordUid: string) => `rvth_e2e_${recordUid}`

export const QUEUE_PATH = `approval-board/projects/${MAIN_PROJECT.uid}/queue`
export const SITE_QUEUE_PATH = `approval-board/projects/${MAIN_PROJECT.uid}/sites/queue`
export const reviewPath = (interventionUid: string) =>
  `approval-board/projects/${MAIN_PROJECT.uid}/interventions/${interventionUid}/review`
export const siteReviewPath = (siteUid: string) =>
  `approval-board/projects/${MAIN_PROJECT.uid}/sites/${siteUid}/review`
export const adminCommentPath = (thread: string) =>
  `approval-board/projects/${MAIN_PROJECT.uid}/threads/${thread}/comments`
export const fieldWorkerCommentPath = (thread: string) =>
  `approval-board/threads/${thread}/comments`
export const adminSiteCommentPath = (siteUid: string) =>
  `approval-board/projects/${MAIN_PROJECT.uid}/sites/${siteUid}/comment`
export const fieldWorkerSiteCommentPath = (siteUid: string) =>
  `approval-board/sites/${siteUid}/comment`

interface ApprovalsPageOptions {
  interventions?: QueueRow[]
  sites?: SiteQueueRow[]
}

/**
 * Mocks every call the approval board makes, backed by a copy of the rows so
 * a decision really moves a card: the review POST changes the copy's status,
 * and the queue the board fetches next reads it. A comment POST adds to the
 * record's thread, which the modal fetches again. Every record starts with
 * `FIELD_WORKER_COMMENT` in its thread.
 *
 * The shared rows are copied, never changed.
 */
export function mockApprovalsPage(
  api: ApiMock,
  {
    interventions = REVIEW_QUEUE,
    sites = SITE_QUEUE,
  }: ApprovalsPageOptions = {},
) {
  const queue = interventions.map(row => ({ ...row }))
  const siteQueue = sites.map(row => ({ ...row }))
  const threads = new Map<string, ReturnType<typeof commentRow>[]>()
  const commentsOf = (recordUid: string) => {
    if (!threads.has(recordUid)) threads.set(recordUid, [FIELD_WORKER_COMMENT])
    return threads.get(recordUid)!
  }
  const threadReply = (recordUid: string, idKey: 'interventionId' | 'siteId') =>
    ok({
      id: 1,
      uid: threadUid(recordUid),
      [idKey]: 1,
      status: 'open',
      createdAt: '2026-03-10T09:00:00Z',
      comments: commentsOf(recordUid),
    })
  const addComment = (
    recordUid: string,
    role: 'admin' | 'contributor',
    body: unknown,
  ) => {
    const { message } = body as { message: string }
    const comment = commentRow({
      uid: `rvcm_e2e_${commentsOf(recordUid).length}`,
      author: USER.name,
      authorRole: role,
      message,
    })
    commentsOf(recordUid).push(comment)
    return ok(comment)
  }
  const recordFromThread = (path: string) =>
    path.match(/threads\/rvth_e2e_([^/]+)\/comments$/)![1]

  api
    // The page reads `requiresInterventionApproval`, but the server sends
    // `requiresApproval`. The gate it would drive is commented out, so the
    // board renders either way.
    .get(
      `approval-board/projects/${MAIN_PROJECT.uid}/requires-approval`,
      ok({ requiresApproval: true }),
    )
    .get(QUEUE_PATH, () =>
      ok({
        data: queue,
        pagination: { total: queue.length, page: 1, limit: 100, totalPages: 1 },
      }),
    )
    .get(SITE_QUEUE_PATH, () =>
      ok({
        data: siteQueue,
        pagination: {
          total: siteQueue.length,
          page: 1,
          limit: 100,
          totalPages: 1,
        },
      }),
    )
    // The modal's rich details (`getInterventionDetails`).
    .get(/^approval-board\/interventions\/[^/]+$/, ({ path }) => {
      const uid = path.split('/').pop()!
      const row = queue.find(r => r.interventionUid === uid)
      return ok({
        interventionUid: uid,
        interventionHid: row?.interventionHid,
        location: null,
        totalTreeCount: row?.totalTreeCount ?? 0,
        totalSampleTreeCount: 0,
        speciesDistribution: { 'Quercus robur': row?.totalTreeCount ?? 0 },
        trees: [],
      })
    })
    .get(
      /^approval-board\/interventions\/[^/]+\/threads\/current$/,
      ({ path }) => threadReply(path.split('/')[2], 'interventionId'),
    )
    .get(/^approval-board\/sites\/[^/]+\/threads\/current$/, ({ path }) =>
      threadReply(path.split('/')[2], 'siteId'),
    )
    .post(
      /^approval-board\/projects\/[^/]+\/interventions\/[^/]+\/review$/,
      ({ path, body }) => {
        const uid = path.split('/')[4]
        const row = queue.find(r => r.interventionUid === uid)!
        row.reviewStatus = (body as { decision: ReviewStatus }).decision
        return ok(row)
      },
    )
    .post(
      /^approval-board\/projects\/[^/]+\/sites\/[^/]+\/review$/,
      ({ path, body }) => {
        const uid = path.split('/')[4]
        const row = siteQueue.find(r => r.siteUid === uid)!
        row.reviewStatus = (body as { decision: ReviewStatus }).decision
        return ok(row)
      },
    )
    .post(
      /^approval-board\/projects\/[^/]+\/threads\/[^/]+\/comments$/,
      ({ path, body }) => addComment(recordFromThread(path), 'admin', body),
    )
    .post(/^approval-board\/threads\/[^/]+\/comments$/, ({ path, body }) =>
      addComment(recordFromThread(path), 'contributor', body),
    )
    .post(
      /^approval-board\/projects\/[^/]+\/sites\/[^/]+\/comment$/,
      ({ path, body }) => addComment(path.split('/')[4], 'admin', body),
    )
    .post(/^approval-board\/sites\/[^/]+\/comment$/, ({ path, body }) =>
      addComment(path.split('/')[2], 'contributor', body),
    )
}
