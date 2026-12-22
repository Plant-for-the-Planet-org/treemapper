import type { Locator, Page } from '@playwright/test'
import type { ApiMock } from '../api-mock'

import { fail, ok } from '../helpers/envelope'
import {
  APPROVED_PLANTING,
  FIELD_WORKER_COMMENT,
  IN_REVIEW_PLANTING,
  IN_REVIEW_SITE,
  NEW_PLANTING,
  NEW_SITE,
  QUEUE_PATH,
  REJECTED_PLANTING,
  SITE_QUEUE_PATH,
  adminCommentPath,
  adminSiteCommentPath,
  fieldWorkerCommentPath,
  fieldWorkerSiteCommentPath,
  mockApprovalsPage,
  reviewPath,
  siteReviewPath,
  threadUid,
} from '../mocks/approvals'
import { MAIN_PROJECT, mockSession } from '../mocks/session'
import { expect, test } from '../test'

// F9 in docs/e2e-user-flows.md: a reviewer works the approval board on
// `/project/<uid>/approvals`, using the modal buttons rather than drag and
// drop (scenario 15 in the testing plan). One drag test sits at the end.

test.use({ loggedIn: true })

const APPROVALS_PAGE = `/project/${MAIN_PROJECT.uid}/approvals`

type ColumnTitle = 'New Requests' | 'In Review' | 'Approved' | 'Rejected'
const COLUMNS: ColumnTitle[] = [
  'New Requests',
  'In Review',
  'Approved',
  'Rejected',
]

// A column is a `role="group"` named by its heading (`aria-labelledby`).
const column = (page: Page, title: ColumnTitle) =>
  page.getByRole('group', { name: title, exact: true })
// dnd-kit gives each card `role="button"`; its name is the card's text, which
// starts with the HID (or the site uid).
const card = (page: Page | Locator, ref: string) =>
  page.getByRole('button', { name: new RegExp(`^${ref}`) })
// The dialog's title is the HID, or the uid for a site.
const reviewDialog = (page: Page, ref: string) =>
  page.getByRole('dialog', { name: ref })
const searchInput = (page: Page) =>
  page.getByPlaceholder('Search HID, site or type...')
const commentInput = (dialog: Locator) =>
  dialog.getByPlaceholder('Write a comment or request changes...')
const reasonInput = (dialog: Locator) =>
  dialog.getByPlaceholder('Explain why this is rejected…')
// The toolbar's segment buttons. The sidebar has a "Sites" button too, so
// they are looked for in the page's main area only.
const toolbarButton = (
  page: Page,
  name: 'Interventions' | 'Sites' | 'All' | 'Mine',
) => page.getByRole('main').getByRole('button', { name, exact: true })

// Waits for a comment to be saved and shown. The box is cleared only after
// the POST and the thread reload. Checking the text alone is not enough:
// React keeps a controlled textarea's text in step with its value, so
// `getByText(message)` also matches the box before anything is sent.
async function expectCommentShown(dialog: Locator, message: string) {
  await expect(commentInput(dialog)).toHaveValue('')
  await expect(dialog.getByText(message)).toBeVisible()
}

interface DecisionCheck {
  // The HID of an intervention, or the uid of a site.
  ref: string
  from: ColumnTitle
  to: ColumnTitle
  // The review POST and the queue GET for this kind of record.
  path: string
  queuePath: string
  body: Record<string, unknown>
}

// One decision, checked the same way in every test: the reviewer acts (`act`),
// then exactly one review POST goes out with the right body, the modal closes,
// the board loads the queue again, and the card sits in its new column.
// The queue check is "at least one more load", not an exact count: how many
// loads the board makes is not part of what a reviewer sees. The column check
// is what proves the new data arrived, because the mock moves the card on the
// "server" and the page never moves it by itself.
async function decide(
  page: Page,
  api: ApiMock,
  dialog: Locator,
  { ref, from, to, path, queuePath, body }: DecisionCheck,
  act: () => Promise<void>,
) {
  const sendsBefore = api.callsTo('POST', path).length
  const loadsBefore = api.callsTo('GET', queuePath).length

  await act()

  await expect
    .poll(() => api.callsTo('POST', path).length)
    .toBe(sendsBefore + 1)
  const sends = api.callsTo('POST', path)
  expect(sends[sends.length - 1].body).toEqual(body)
  await expect(dialog).toBeHidden()
  await expect
    .poll(() => api.callsTo('GET', queuePath).length)
    .toBeGreaterThan(loadsBefore)
  await expect(card(column(page, to), ref)).toBeVisible()
  await expect(card(column(page, from), ref)).toHaveCount(0)
}

async function openBoard(page: Page) {
  await page.goto(APPROVALS_PAGE)
  await expect(
    page.getByRole('heading', { name: 'Approval board' }),
  ).toBeVisible()
  await expect(card(page, NEW_PLANTING.interventionHid)).toBeVisible()
}

// The droppable is the zone under the column header (`useDroppable` in
// `ApprovalColumn`), not the whole column. It has no role or label, so it is
// found by structure: the column's child that does not hold the `h3` title.
const dropZone = (page: Page, title: ColumnTitle) =>
  column(page, title).locator(':scope > div:not(:has(h3))')

// Picks a card up and holds it over a column's drop zone with the real mouse,
// as a user does, without letting go. Points come from the elements' live
// boxes, never from fixed pixels. The board does not auto-scroll while
// dragging, so both ends must be on screen.
async function holdCardOver(page: Page, cardLocator: Locator, zone: Locator) {
  await expect(cardLocator).toBeInViewport()
  await expect(zone).toBeInViewport()
  const from = await cardLocator.boundingBox()
  const to = await zone.boundingBox()
  if (!from || !to) throw new Error('card or drop zone has no box')

  // The pointer sensor starts a drag only after an 8px move, so the mouse
  // moves in steps rather than jumping.
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    from.x + from.width / 2 + 20,
    from.y + from.height / 2,
    { steps: 5 },
  )
  // Near the top of the zone, but never past the middle of a short one.
  await page.mouse.move(
    to.x + to.width / 2,
    to.y + Math.min(to.height / 2, 40),
    { steps: 10 },
  )
}

async function dragCardTo(page: Page, cardLocator: Locator, zone: Locator) {
  await holdCardOver(page, cardLocator, zone)
  // No "is over" check before releasing: the board uses `closestCorners`, so
  // the winning droppable is often a card in the column, and the zone's ring
  // only shows when the zone itself wins. The drop is judged by its outcome.
  await page.mouse.up()
}

async function openCard(page: Page, ref: string) {
  // The thread loads after the dialog opens. Wait for its response and for the
  // "Loading…" state to clear, so a click on a decision button cannot race it.
  // This waits for the load to finish, not for any particular comment, so it
  // also works for a record whose thread is empty. Either signal alone is not
  // enough: "Loading…" is hidden before the load starts, and the response can
  // land a tick before React re-renders.
  const threadLoaded = page.waitForResponse(res =>
    /approval-board\/(interventions|sites)\/[^/]+\/threads\/current/.test(
      res.url(),
    ),
  )
  await card(page, ref).click()
  const dialog = reviewDialog(page, ref)
  await expect(dialog).toBeVisible()
  await threadLoaded
  await expect(dialog.getByText('Loading…')).toBeHidden()
  return dialog
}

test.describe('F9. Review a submission on the approval board', () => {
  test.beforeEach(({ api }) => {
    mockSession(api)
    mockApprovalsPage(api)
  })

  test.describe('the board', () => {
    test('an owner sees each card in the column for its status', async ({
      page,
    }) => {
      await openBoard(page)

      const placements: [string, ColumnTitle][] = [
        [NEW_PLANTING.interventionHid, 'New Requests'],
        [IN_REVIEW_PLANTING.interventionHid, 'In Review'],
        [APPROVED_PLANTING.interventionHid, 'Approved'],
        [REJECTED_PLANTING.interventionHid, 'Rejected'],
      ]
      for (const [hid, title] of placements) {
        await expect(card(column(page, title), hid)).toBeVisible()
      }
      // New and in review count as waiting; decided ones do not.
      await expect(page.getByText('2 awaiting review')).toBeVisible()
    })

    test('"Mine" shows only the cards the signed-in user submitted', async ({
      page,
    }) => {
      await openBoard(page)

      await toolbarButton(page, 'Mine').click()
      await expect(card(page, IN_REVIEW_PLANTING.interventionHid)).toBeVisible()
      await expect(card(page, NEW_PLANTING.interventionHid)).toHaveCount(0)
      await expect(card(page, APPROVED_PLANTING.interventionHid)).toHaveCount(0)

      await toolbarButton(page, 'All').click()
      await expect(card(page, NEW_PLANTING.interventionHid)).toBeVisible()
    })

    test('searching by HID or type narrows the cards', async ({
      page,
      api,
    }) => {
      await openBoard(page)
      const loadsBefore = api.callsTo('GET', QUEUE_PATH).length

      await searchInput(page).fill(
        APPROVED_PLANTING.interventionHid.toLowerCase(),
      )
      await expect(card(page, APPROVED_PLANTING.interventionHid)).toBeVisible()
      await expect(card(page, NEW_PLANTING.interventionHid)).toHaveCount(0)

      // The type is matched as stored, with its hyphens.
      await searchInput(page).fill('fire-suppression')
      await expect(card(page, REJECTED_PLANTING.interventionHid)).toBeVisible()
      await expect(card(page, APPROVED_PLANTING.interventionHid)).toHaveCount(0)

      await searchInput(page).fill('')
      await expect(card(page, NEW_PLANTING.interventionHid)).toBeVisible()
      // The search runs over the loaded cards; it asks the server nothing.
      expect(api.callsTo('GET', QUEUE_PATH)).toHaveLength(loadsBefore)
    })

    test('search matches part of a HID or type, in any case', async ({
      page,
    }) => {
      await openBoard(page)

      // The end of a HID, in lower case.
      await searchInput(page).fill('a03')
      await expect(card(page, APPROVED_PLANTING.interventionHid)).toBeVisible()
      await expect(card(page, NEW_PLANTING.interventionHid)).toHaveCount(0)

      // Part of a type, in mixed case.
      await searchInput(page).fill('SINGLE-Tree')
      await expect(card(page, IN_REVIEW_PLANTING.interventionHid)).toBeVisible()
      await expect(card(page, APPROVED_PLANTING.interventionHid)).toHaveCount(0)
    })

    test('a search that matches nothing empties every column', async ({
      page,
    }) => {
      await openBoard(page)

      await searchInput(page).fill('E2E no such record')
      for (const title of COLUMNS) {
        await expect(
          column(page, title).getByText('No interventions'),
        ).toBeVisible()
      }

      await searchInput(page).fill('')
      await expect(card(page, NEW_PLANTING.interventionHid)).toBeVisible()
    })

    test('the search and "Mine" stay on when switching to Sites', async ({
      page,
    }) => {
      await openBoard(page)

      // A site name matches no intervention...
      await searchInput(page).fill(IN_REVIEW_SITE.siteName)
      await expect(
        column(page, 'In Review').getByText('No interventions'),
      ).toBeVisible()
      // ...and on the Sites tab it finds that site only.
      await toolbarButton(page, 'Sites').click()
      await expect(
        card(column(page, 'In Review'), IN_REVIEW_SITE.siteUid),
      ).toBeVisible()
      await expect(card(page, NEW_SITE.siteUid)).toHaveCount(0)

      // The signed-in user submitted no site.
      await toolbarButton(page, 'Mine').click()
      await expect(card(page, IN_REVIEW_SITE.siteUid)).toHaveCount(0)
      await toolbarButton(page, 'All').click()
      await expect(card(page, IN_REVIEW_SITE.siteUid)).toBeVisible()
    })
    test('an owner with nothing to review sees empty columns', async ({
      page,
      api,
    }) => {
      // Newest handlers win, so this replaces the default queues.
      mockApprovalsPage(api, { interventions: [], sites: [] })
      await page.goto(APPROVALS_PAGE)

      await expect(
        page.getByRole('heading', { name: 'Approval board' }),
      ).toBeVisible()
      for (const title of [
        'New Requests',
        'In Review',
        'Approved',
        'Rejected',
      ] as const) {
        await expect(
          column(page, title).getByText('No interventions'),
        ).toBeVisible()
      }
      await expect(page.getByText(/awaiting review/)).toHaveCount(0)
      // The empty columns above would look the same if the page never asked
      // for the queue. Check the request was made. This test answers it with
      // an empty list; a failed queue call is not covered here.
      await expect
        .poll(() => api.callsTo('GET', QUEUE_PATH).length)
        .toBeGreaterThan(0)
    })
  })

  test.describe('decisions', () => {
    test('"Start review" moves a new request to In Review', async ({
      page,
      api,
    }) => {
      await openBoard(page)
      const hid = NEW_PLANTING.interventionHid
      const dialog = await openCard(page, hid)
      // A new request offers only "Start review".
      await expect(dialog.getByRole('button', { name: 'Approve' })).toHaveCount(
        0,
      )

      await decide(
        page,
        api,
        dialog,
        {
          ref: hid,
          from: 'New Requests',
          to: 'In Review',
          path: reviewPath(NEW_PLANTING.interventionUid),
          queuePath: QUEUE_PATH,
          body: { decision: 'in_review' },
        },
        () => dialog.getByRole('button', { name: 'Start review' }).click(),
      )
    })

    test('"Approve" moves an in-review card to Approved', async ({
      page,
      api,
    }) => {
      await openBoard(page)
      const hid = IN_REVIEW_PLANTING.interventionHid
      const dialog = await openCard(page, hid)

      await decide(
        page,
        api,
        dialog,
        {
          ref: hid,
          from: 'In Review',
          to: 'Approved',
          path: reviewPath(IN_REVIEW_PLANTING.interventionUid),
          queuePath: QUEUE_PATH,
          body: { decision: 'approved' },
        },
        () => dialog.getByRole('button', { name: 'Approve' }).click(),
      )
    })

    test('"Reject" needs a reason, and sends it with the decision', async ({
      page,
      api,
    }) => {
      await openBoard(page)
      const hid = IN_REVIEW_PLANTING.interventionHid
      const dialog = await openCard(page, hid)
      const reason = 'E2E: the photos show a different site.'

      await dialog.getByRole('button', { name: 'Reject' }).click()
      await expect(dialog.getByText('Reject submission')).toBeVisible()
      const confirmReject = dialog.getByRole('button', { name: 'Reject' })
      await expect(confirmReject).toBeDisabled()
      // Spaces alone are not a reason.
      await reasonInput(dialog).fill('   ')
      await expect(confirmReject).toBeDisabled()

      await reasonInput(dialog).fill(reason)

      await decide(
        page,
        api,
        dialog,
        {
          ref: hid,
          from: 'In Review',
          to: 'Rejected',
          path: reviewPath(IN_REVIEW_PLANTING.interventionUid),
          queuePath: QUEUE_PATH,
          body: { decision: 'rejected', note: reason },
        },
        () => confirmReject.click(),
      )
    })

    test('"Cancel" on the reject form goes back to the decision buttons', async ({
      page,
      api,
    }) => {
      await openBoard(page)
      const dialog = await openCard(page, IN_REVIEW_PLANTING.interventionHid)

      await dialog.getByRole('button', { name: 'Reject' }).click()
      await reasonInput(dialog).fill('E2E: not sure yet.')
      await dialog.getByRole('button', { name: 'Cancel' }).click()

      await expect(
        dialog.getByRole('button', { name: 'Approve' }),
      ).toBeVisible()
      await expect(reasonInput(dialog)).toHaveCount(0)
      expect(api.callsTo('POST', /\/review$/)).toHaveLength(0)
    })

    test('a refused decision shows the server message and keeps the card where it was', async ({
      page,
      api,
    }) => {
      const message = 'E2E: this intervention was already decided.'
      api.post(
        reviewPath(IN_REVIEW_PLANTING.interventionUid),
        fail(409, message),
      )
      await openBoard(page)
      const hid = IN_REVIEW_PLANTING.interventionHid
      const dialog = await openCard(page, hid)

      await dialog.getByRole('button', { name: 'Approve' }).click()

      await expect(
        page.getByRole('alert').filter({ hasText: message }),
      ).toBeVisible()
      // The request that was refused is the one the reviewer asked for.
      const reviews = api.callsTo(
        'POST',
        reviewPath(IN_REVIEW_PLANTING.interventionUid),
      )
      expect(reviews).toHaveLength(1)
      expect(reviews[0].body).toEqual({ decision: 'approved' })
      // The modal stays open so the reviewer can try again.
      await expect(
        dialog.getByRole('button', { name: 'Approve' }),
      ).toBeEnabled()
      await dialog.getByRole('button', { name: 'Close' }).click()
      await expect(card(column(page, 'In Review'), hid)).toBeVisible()
    })

    test('a refused rejection keeps the reason so the reviewer can try again', async ({
      page,
      api,
    }) => {
      const message = 'E2E: this intervention was already decided.'
      const path = reviewPath(IN_REVIEW_PLANTING.interventionUid)
      api.post(path, fail(409, message))
      await openBoard(page)
      const hid = IN_REVIEW_PLANTING.interventionHid
      const dialog = await openCard(page, hid)
      const reason = 'E2E: the photos show a different site.'

      await dialog.getByRole('button', { name: 'Reject' }).click()
      await reasonInput(dialog).fill(reason)
      // The form's own "Reject" replaced the decision buttons.
      await dialog.getByRole('button', { name: 'Reject' }).click()

      await expect(
        page.getByRole('alert').filter({ hasText: message }),
      ).toBeVisible()
      const reviews = api.callsTo('POST', path)
      expect(reviews).toHaveLength(1)
      expect(reviews[0].body).toEqual({ decision: 'rejected', note: reason })
      await expect(reasonInput(dialog)).toHaveValue(reason)
      await expect(dialog.getByRole('button', { name: 'Reject' })).toBeEnabled()
      await dialog.getByRole('button', { name: 'Close' }).click()
      await expect(card(column(page, 'In Review'), hid)).toBeVisible()
    })

    test('a double click on "Approve" sends one decision', async ({
      page,
      api,
    }) => {
      // The reply waits until the test lets it go, so the second click lands
      // while the first decision is still on its way.
      let release!: () => void
      const held = new Promise<void>(resolve => {
        release = resolve
      })
      const path = reviewPath(IN_REVIEW_PLANTING.interventionUid)
      api.post(path, async () => {
        await held
        return ok({ ...IN_REVIEW_PLANTING, reviewStatus: 'approved' })
      })
      await openBoard(page)
      const dialog = await openCard(page, IN_REVIEW_PLANTING.interventionHid)
      const approveButton = dialog.getByRole('button', { name: 'Approve' })

      await approveButton.dblclick()

      await expect.poll(() => api.callsTo('POST', path).length).toBe(1)
      // While it is on its way, both decisions are locked.
      await expect(approveButton).toBeDisabled()
      await expect(
        dialog.getByRole('button', { name: 'Reject' }),
      ).toBeDisabled()
      release()
      await expect(dialog).toBeHidden()
      // Counted again after the reply, so a late second POST is caught too.
      expect(api.callsTo('POST', path)).toHaveLength(1)
    })

    for (const row of [APPROVED_PLANTING, REJECTED_PLANTING]) {
      test(`a card that is ${row.reviewStatus} shows its outcome and no actions`, async ({
        page,
      }) => {
        await openBoard(page)
        const dialog = await openCard(page, row.interventionHid)

        await expect(dialog.getByText('This decision is final.')).toBeVisible()
        await expect(
          dialog.getByText(
            `This intervention is ${row.reviewStatus}. The discussion is closed.`,
          ),
        ).toBeVisible()
        for (const name of ['Start review', 'Approve', 'Reject', 'Comment']) {
          await expect(
            dialog.getByRole('button', { name, exact: true }),
          ).toHaveCount(0)
        }
        await expect(commentInput(dialog)).toHaveCount(0)
      })
    }
  })

  test.describe('discussion', () => {
    test('opening a card loads the discussion thread, for an intervention and a site', async ({
      page,
    }) => {
      await openBoard(page)

      const interventionDialog = await openCard(
        page,
        NEW_PLANTING.interventionHid,
      )
      await expect(
        interventionDialog.getByText(FIELD_WORKER_COMMENT.message),
      ).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(interventionDialog).toBeHidden()

      await toolbarButton(page, 'Sites').click()
      const siteDialog = await openCard(page, NEW_SITE.siteUid)
      await expect(
        siteDialog.getByText(FIELD_WORKER_COMMENT.message),
      ).toBeVisible()
    })

    test('an owner comments through the reviewer route and sees the comment in the thread', async ({
      page,
      api,
    }) => {
      await openBoard(page)
      const dialog = await openCard(page, IN_REVIEW_PLANTING.interventionHid)
      const thread = threadUid(IN_REVIEW_PLANTING.interventionUid)
      const message = 'E2E: please add a photo of the tag.'

      await expect(
        dialog.getByLabel('Internal note (visible to reviewers only)'),
      ).toBeVisible()
      await commentInput(dialog).fill(message)
      await dialog.getByRole('button', { name: 'Comment' }).click()

      await expectCommentShown(dialog, message)
      const comments = api.callsTo('POST', adminCommentPath(thread))
      expect(comments).toHaveLength(1)
      expect(comments[0].body).toEqual({ type: 'general', message })
      expect(api.callsTo('POST', fieldWorkerCommentPath(thread))).toHaveLength(
        0,
      )
      // Commenting is not a decision: the modal stays open on the same card.
      await expect(
        dialog.getByRole('button', { name: 'Approve' }),
      ).toBeVisible()
    })

    test('"Comment" stays disabled until there is text to send', async ({
      page,
      api,
    }) => {
      await openBoard(page)
      const dialog = await openCard(page, IN_REVIEW_PLANTING.interventionHid)
      const commentButton = dialog.getByRole('button', { name: 'Comment' })

      await expect(commentButton).toBeDisabled()
      // Spaces alone are not a comment.
      await commentInput(dialog).fill('   ')
      await expect(commentButton).toBeDisabled()
      await commentInput(dialog).fill('E2E: a real comment.')
      await expect(commentButton).toBeEnabled()

      expect(api.callsTo('POST', /\/comments?$/)).toHaveLength(0)
    })

    test('a refused comment shows the server message and keeps the text', async ({
      page,
      api,
    }) => {
      const thread = threadUid(IN_REVIEW_PLANTING.interventionUid)
      const refusal = 'E2E: cannot comment on a closed thread.'
      api.post(adminCommentPath(thread), fail(400, refusal))
      await openBoard(page)
      const dialog = await openCard(page, IN_REVIEW_PLANTING.interventionHid)
      const message = 'E2E: please add a photo of the tag.'

      await commentInput(dialog).fill(message)
      await dialog.getByRole('button', { name: 'Comment' }).click()

      await expect(
        page.getByRole('alert').filter({ hasText: refusal }),
      ).toBeVisible()
      const comments = api.callsTo('POST', adminCommentPath(thread))
      expect(comments).toHaveLength(1)
      expect(comments[0].body).toEqual({ type: 'general', message })
      // Nothing is lost: the text waits in the box for another try.
      await expect(commentInput(dialog)).toHaveValue(message)
      await expect(
        dialog.getByRole('button', { name: 'Comment' }),
      ).toBeEnabled()
    })

    test('a contributor comments through the field worker route, with no internal note', async ({
      page,
      api,
    }) => {
      // The server serves the queue to a contributor only when they hold the
      // `approve_intervention` extra permission; the web never reads it, so
      // the board treats them as a field worker.
      mockSession(api, {
        projects: [{ ...MAIN_PROJECT, userRole: 'contributor' }],
      })
      await page.goto(APPROVALS_PAGE)
      const dialog = await openCard(page, IN_REVIEW_PLANTING.interventionHid)
      const thread = threadUid(IN_REVIEW_PLANTING.interventionUid)
      const message = 'E2E: the tag photo is now attached.'

      await expect(dialog.getByLabel(/Internal note/)).toHaveCount(0)
      await commentInput(dialog).fill(message)
      await dialog.getByRole('button', { name: 'Comment' }).click()

      await expectCommentShown(dialog, message)
      const comments = api.callsTo('POST', fieldWorkerCommentPath(thread))
      expect(comments).toHaveLength(1)
      expect(comments[0].body).toEqual({ type: 'general', message })
      expect(api.callsTo('POST', adminCommentPath(thread))).toHaveLength(0)
    })
  })

  test.describe('sites', () => {
    test('the Sites tab shows the site queue in its columns', async ({
      page,
    }) => {
      await openBoard(page)

      await toolbarButton(page, 'Sites').click()

      await expect(
        card(column(page, 'New Requests'), NEW_SITE.siteUid),
      ).toBeVisible()
      await expect(
        card(column(page, 'In Review'), IN_REVIEW_SITE.siteUid),
      ).toBeVisible()
      await expect(column(page, 'Approved').getByText('No sites')).toBeVisible()
      await expect(card(page, NEW_PLANTING.interventionHid)).toHaveCount(0)
    })

    test('an owner starts review on a site, then approves it', async ({
      page,
      api,
    }) => {
      await openBoard(page)
      await toolbarButton(page, 'Sites').click()
      const uid = NEW_SITE.siteUid
      const site = {
        ref: uid,
        path: siteReviewPath(uid),
        queuePath: SITE_QUEUE_PATH,
      }

      let dialog = await openCard(page, uid)
      await expect(
        dialog.getByRole('heading', { name: NEW_SITE.siteName }),
      ).toBeVisible()
      await decide(
        page,
        api,
        dialog,
        {
          ...site,
          from: 'New Requests',
          to: 'In Review',
          body: { decision: 'in_review' },
        },
        () => dialog.getByRole('button', { name: 'Start review' }).click(),
      )

      dialog = await openCard(page, uid)
      await decide(
        page,
        api,
        dialog,
        {
          ...site,
          from: 'In Review',
          to: 'Approved',
          body: { decision: 'approved' },
        },
        () => dialog.getByRole('button', { name: 'Approve' }).click(),
      )
    })

    test('an owner comments on a site through the site comment route', async ({
      page,
      api,
    }) => {
      await openBoard(page)
      await toolbarButton(page, 'Sites').click()
      const dialog = await openCard(page, IN_REVIEW_SITE.siteUid)
      const message = 'E2E: the boundary crosses the river.'

      await commentInput(dialog).fill(message)
      await dialog.getByRole('button', { name: 'Comment' }).click()

      await expectCommentShown(dialog, message)
      const comments = api.callsTo(
        'POST',
        adminSiteCommentPath(IN_REVIEW_SITE.siteUid),
      )
      expect(comments).toHaveLength(1)
      expect(comments[0].body).toEqual({ type: 'general', message })
    })

    test('an owner rejects a site with a reason', async ({ page, api }) => {
      await openBoard(page)
      await toolbarButton(page, 'Sites').click()
      const uid = IN_REVIEW_SITE.siteUid
      const dialog = await openCard(page, uid)
      const reason = 'E2E: the boundary crosses the river.'

      await dialog.getByRole('button', { name: 'Reject' }).click()
      await reasonInput(dialog).fill(reason)

      await decide(
        page,
        api,
        dialog,
        {
          ref: uid,
          from: 'In Review',
          to: 'Rejected',
          path: siteReviewPath(uid),
          queuePath: SITE_QUEUE_PATH,
          body: { decision: 'rejected', note: reason },
        },
        () => dialog.getByRole('button', { name: 'Reject' }).click(),
      )
    })

    test('a refused site decision shows the server message and keeps the site where it was', async ({
      page,
      api,
    }) => {
      const message = 'E2E: this site was already moved.'
      const uid = NEW_SITE.siteUid
      api.post(siteReviewPath(uid), fail(409, message))
      await openBoard(page)
      await toolbarButton(page, 'Sites').click()
      const dialog = await openCard(page, uid)

      await dialog.getByRole('button', { name: 'Start review' }).click()

      await expect(
        page.getByRole('alert').filter({ hasText: message }),
      ).toBeVisible()
      const reviews = api.callsTo('POST', siteReviewPath(uid))
      expect(reviews).toHaveLength(1)
      expect(reviews[0].body).toEqual({ decision: 'in_review' })
      await expect(
        dialog.getByRole('button', { name: 'Start review' }),
      ).toBeEnabled()
      await dialog.getByRole('button', { name: 'Close' }).click()
      await expect(card(column(page, 'New Requests'), uid)).toBeVisible()
    })

    test('a contributor comments on a site through the field worker route', async ({
      page,
      api,
    }) => {
      // As in the intervention test: a contributor reaches the board only
      // with an extra permission, which the web never reads.
      mockSession(api, {
        projects: [{ ...MAIN_PROJECT, userRole: 'contributor' }],
      })
      await page.goto(APPROVALS_PAGE)
      await toolbarButton(page, 'Sites').click()
      const uid = IN_REVIEW_SITE.siteUid
      const dialog = await openCard(page, uid)
      const message = 'E2E: I walked the boundary again.'

      await expect(dialog.getByLabel(/Internal note/)).toHaveCount(0)
      await commentInput(dialog).fill(message)
      await dialog.getByRole('button', { name: 'Comment' }).click()

      await expectCommentShown(dialog, message)
      const comments = api.callsTo('POST', fieldWorkerSiteCommentPath(uid))
      expect(comments).toHaveLength(1)
      expect(comments[0].body).toEqual({ type: 'general', message })
      expect(api.callsTo('POST', adminSiteCommentPath(uid))).toHaveLength(0)
    })
  })

  test.describe('drag and drop', () => {
    test('dragging a new request onto In Review starts the review', async ({
      page,
      api,
    }) => {
      await openBoard(page)
      const hid = NEW_PLANTING.interventionHid
      const path = reviewPath(NEW_PLANTING.interventionUid)

      await dragCardTo(
        page,
        card(column(page, 'New Requests'), hid),
        dropZone(page, 'In Review'),
      )

      await expect(card(column(page, 'In Review'), hid)).toBeVisible()
      await expect(card(column(page, 'New Requests'), hid)).toHaveCount(0)
      // The move must have reached the API, not only the screen.
      await expect.poll(() => api.callsTo('POST', path)).toHaveLength(1)
      expect(api.callsTo('POST', path)[0].body).toEqual({
        decision: 'in_review',
      })
      // Dropping is not a click: no modal opens.
      await expect(reviewDialog(page, hid)).toHaveCount(0)
    })

    test('dropping a card back on New Requests is refused with a message', async ({
      page,
      api,
    }) => {
      await openBoard(page)
      const hid = IN_REVIEW_PLANTING.interventionHid

      await dragCardTo(
        page,
        card(column(page, 'In Review'), hid),
        dropZone(page, 'New Requests'),
      )

      // The message is shown by the same step that would send the move, so
      // once it is on screen no POST can still be on its way.
      await expect(
        page
          .getByRole('alert')
          .filter({ hasText: 'Cannot move items back to New Requests' }),
      ).toBeVisible()
      expect(api.callsTo('POST', /\/review$/)).toHaveLength(0)
      await expect(card(column(page, 'In Review'), hid)).toBeVisible()
    })

    test('pressing Escape during a drag puts the card back and sends nothing', async ({
      page,
      api,
    }) => {
      await openBoard(page)
      const hid = NEW_PLANTING.interventionHid

      await holdCardOver(
        page,
        card(column(page, 'New Requests'), hid),
        dropZone(page, 'In Review'),
      )
      await page.keyboard.press('Escape')
      await page.mouse.up()
      // The drag overlay is a second copy of the card while it animates back,
      // so wait for one card before clicking it.
      await expect(card(page, hid)).toHaveCount(1)

      // A cancelled drag shows nothing, so the card is opened to prove the
      // board settled: a move sent on release would have been recorded by
      // now, and would have taken "Start review" away.
      const dialog = await openCard(page, hid)
      await expect(
        dialog.getByRole('button', { name: 'Start review' }),
      ).toBeVisible()
      expect(api.callsTo('POST', /\/review$/)).toHaveLength(0)
    })
  })
})
