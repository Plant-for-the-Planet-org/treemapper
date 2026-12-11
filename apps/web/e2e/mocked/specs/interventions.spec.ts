import type { Page } from '@playwright/test'
import type { ApiMock } from '../api-mock'
import type { InterventionRow } from '../mocks/interventions'

import { expect, test } from '../test'
import { fail, ok } from '../helpers/envelope'
import {
  HEDGE_ROW,
  INTERVENTIONS,
  interventionListReply,
  interventionRow,
  LONE_OAK,
  mockInterventionsPage,
  mockNewInterventionPage,
  OAK_GROVE,
  SPECIES,
} from '../mocks/interventions'
import { MAIN_PROJECT, mockSession } from '../mocks/session'
import { EAST_SITE, NORTH_SITE } from '../mocks/sites'

// F5 in docs/e2e-user-flows.md: a manager finds interventions on
// `/project/<uid>/intervention`, opens one, edits or deletes it, and edits
// several at once.

test.use({ loggedIn: true })

const LIST_PAGE = `/project/${MAIN_PROJECT.uid}/intervention`
const LIST_PATH = `interventions/projects/${MAIN_PROJECT.uid}`

const listCalls = (api: ApiMock) => api.callsTo('GET', LIST_PATH)

/**
 * The query of the newest list call. The page fetches the list twice on
 * mount (two effects, and StrictMode in dev), so tests read the last call,
 * and count load calls only as "more than before", never an exact number.
 */
const lastQuery = (api: ApiMock) => listCalls(api).at(-1)?.url.searchParams

/** `PUT interventions/<uid>/<project>/edit` sends its own envelope (`success` plus `statusCode`). */
const SITE_EDITED = {
  success: true,
  statusCode: 200,
  message: 'Intervention updated successfully',
  data: {},
}

/** A card in the list, found by its HID. */
const card = (page: Page, hid: string) =>
  page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByText(hid, { exact: true }) })

/** The detail pane's header line for one intervention. */
const detailHid = (page: Page, row: InterventionRow) =>
  page.getByText(`HID: ${row.hid}`)

async function openList(page: Page, first: InterventionRow = OAK_GROVE) {
  await page.goto(LIST_PAGE)
  // The page selects the first intervention once the list is in.
  await expect(detailHid(page, first)).toBeVisible()
}

test.describe('F5. Find and manage interventions', () => {
  test.beforeEach(async ({ api }) => {
    mockSession(api)
  })

  test.describe('filters and search', () => {
    test('applying and clearing type and site filters updates the list', async ({
      page,
      api,
    }) => {
      mockInterventionsPage(api)
      await openList(page)
      await expect(card(page, LONE_OAK.hid)).toBeVisible()

      await page.getByRole('button', { name: 'Filter' }).click()
      // The "Type" and "Site" labels are not tied to their selects; each
      // trigger shows its "All ..." value until something is picked.
      await page.getByRole('combobox').filter({ hasText: 'All Types' }).click()
      await page
        .getByRole('option', { name: 'Multi Tree Registration' })
        .click()
      await expect
        .poll(() => lastQuery(api)?.get('type'))
        .toBe('multi-tree-registration')

      await page.getByRole('combobox').filter({ hasText: 'All Sites' }).click()
      await page.getByRole('option', { name: NORTH_SITE.name }).click()
      // The site filter sends the site's numeric id, not its uid.
      await expect
        .poll(() => lastQuery(api)?.get('projectSiteId'))
        .toBe(String(NORTH_SITE.id))
      expect(lastQuery(api)?.get('type')).toBe('multi-tree-registration')

      await expect(card(page, OAK_GROVE.hid)).toBeVisible()
      await expect(card(page, HEDGE_ROW.hid)).toBeHidden()
      await expect(card(page, LONE_OAK.hid)).toBeHidden()
      await expect(
        page.getByRole('button', { name: 'Type: Multi Tree Registration' }),
      ).toBeVisible()
      await expect(
        page.getByRole('button', { name: `Site: ${NORTH_SITE.name}` }),
      ).toBeVisible()

      await page
        .getByRole('button', { name: 'Clear all filters', exact: true })
        .click()
      await expect
        .poll(() => {
          const query = lastQuery(api)
          return [query?.has('type'), query?.has('projectSiteId')]
        })
        .toEqual([false, false])
      await expect(card(page, LONE_OAK.hid)).toBeVisible()
      await expect(page.getByRole('button', { name: /^Type:/ })).toBeHidden()
    })

    test('a capture mode becomes a query parameter', async ({ page, api }) => {
      mockInterventionsPage(api)
      await openList(page)

      await page.getByRole('button', { name: 'Filter' }).click()
      await page
        .getByRole('combobox')
        .filter({ hasText: 'All Capture Modes' })
        .click()
      await page.getByRole('option', { name: 'On Site' }).click()
      await expect
        .poll(() => lastQuery(api)?.get('captureMode'))
        .toBe('on-site')
    })

    test('searching by HID sends one debounced request', async ({
      page,
      api,
    }) => {
      mockInterventionsPage(api)
      await openList(page)

      // Typed key by key, as a user would, so a missing debounce would send
      // a call per key.
      await page
        .getByPlaceholder('Search by HID...')
        .pressSequentially(HEDGE_ROW.hid, { delay: 30 })
      await expect
        .poll(() => lastQuery(api)?.get('searchHid'))
        .toBe(HEDGE_ROW.hid)
      const sent = listCalls(api)
        .map(call => call.url.searchParams.get('searchHid'))
        .filter(Boolean)
      expect(sent).toEqual([HEDGE_ROW.hid])

      await expect(card(page, HEDGE_ROW.hid)).toBeVisible()
      await expect(card(page, OAK_GROVE.hid)).toBeHidden()
    })

    test('the "This Month" date preset sends the first and last day of the month', async ({
      page,
      api,
    }) => {
      // Only the date is fixed; timers still run, so the list loads as usual.
      await page.clock.setFixedTime(new Date('2026-06-15T10:00:00Z'))
      mockInterventionsPage(api)
      await openList(page)
      expect(lastQuery(api)?.has('interventionStartDate')).toBe(false)

      await page.getByRole('button', { name: 'All Time' }).click()
      await page.getByRole('button', { name: 'This Month' }).click()
      await expect
        .poll(() => {
          const query = lastQuery(api)
          return [
            query?.get('interventionStartDate'),
            query?.get('interventionStartDateTo'),
          ]
        })
        .toEqual(['2026-06-01', '2026-06-30'])
      await expect(
        page.getByRole('button', { name: 'Jun 1, 2026 - Jun 30, 2026' }),
      ).toBeVisible()

      // "All Time" takes the range off again.
      await page.getByRole('button', { name: 'All Time', exact: true }).click()
      await expect
        .poll(() => {
          const query = lastQuery(api)
          return [
            query?.has('interventionStartDate'),
            query?.has('interventionStartDateTo'),
          ]
        })
        .toEqual([false, false])
    })
  })

  test.describe('deep links', () => {
    // #1166, seen in dev and in the production build.
    // Both load effects in intervention/page.tsx run on mount. The first
    // selects the `?id=` row; the second has no target, still sees no
    // selection in its closure, and selects row 0. It answers last, so the
    // link always shows the first intervention. The next test passes only
    // because the lookup by uid adds one more round trip.
    test('?id= opens that intervention when it is on the first page', async ({
      page,
      api,
    }) => {
      // Remove this line when #1166 is fixed.
      test.fail(
        true,
        '#1166: a deep link to a row on page 1 shows the first row',
      )
      mockInterventionsPage(api)

      await page.goto(`${LIST_PAGE}?id=${HEDGE_ROW.uid}`)
      await expect(detailHid(page, HEDGE_ROW)).toBeVisible()
      await expect(detailHid(page, OAK_GROVE)).toBeHidden()
    })

    test('?id= asks for the intervention by uid when it is not on the first page', async ({
      page,
      api,
    }) => {
      const older = interventionRow({
        id: 14,
        hid: 'E2E1004',
        type: 'fencing',
        treeCount: 0,
        startDate: '2025-11-01T00:00:00.000Z',
      })
      mockInterventionsPage(api)
      // Only a lookup by uid finds it; the plain list does not have it.
      const listReply = interventionListReply(INTERVENTIONS)
      const lookupReply = interventionListReply([older])
      api.get(LIST_PATH, req =>
        req.url.searchParams.has('uid') ? lookupReply(req) : listReply(req),
      )

      await page.goto(`${LIST_PAGE}?id=${older.uid}`)
      await expect(detailHid(page, older)).toBeVisible()

      const lookups = listCalls(api).filter(call =>
        call.url.searchParams.has('uid'),
      )
      expect(lookups.length).toBeGreaterThan(0)
      for (const lookup of lookups) {
        expect(Object.fromEntries(lookup.url.searchParams)).toEqual({
          uid: older.uid,
          limit: '1',
        })
      }
    })
  })

  test.describe('detail and edits', () => {
    test('the detail shows the species, the sample trees and the site', async ({
      page,
      api,
    }) => {
      mockInterventionsPage(api)
      await openList(page)

      await expect(
        page.getByRole('heading', { name: 'Species Planted (2)' }),
      ).toBeVisible()
      await expect(
        page.getByRole('heading', { name: SPECIES[0].scientificName }),
      ).toBeVisible()
      await expect(
        page.getByRole('heading', { name: SPECIES[1].scientificName }),
      ).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'Sample Trees (2)' }),
      ).toBeVisible()
      // Once on the card, once in the detail's "Site" row.
      await expect(page.getByText(NORTH_SITE.name)).toHaveCount(2)

      // Another card opens its own detail and puts its uid in the URL.
      await card(page, LONE_OAK.hid).click()
      await expect(detailHid(page, LONE_OAK)).toBeVisible()
      await expect(page).toHaveURL(`${LIST_PAGE}?id=${LONE_OAK.uid}`)
      await expect(page.getByText('Not assigned')).toBeVisible()
    })

    test('an owner edits the description inline', async ({ page, api }) => {
      mockInterventionsPage(api)
      const editPath = `interventions/${OAK_GROVE.uid}/${MAIN_PROJECT.uid}`
      // `interventionEdit` returns a boolean, wrapped by the interceptor.
      api.put(editPath, ok(true))
      await openList(page)

      await startDescriptionEdit(page)
      await page.getByPlaceholder('Add description...').fill('Checked by E2E.')
      await descriptionSaveButton(page).click()

      await expect(
        page.getByText('Intervention updated successfully'),
      ).toBeVisible()
      const saves = api.callsTo('PUT', editPath)
      expect(saves).toHaveLength(1)
      expect(saves[0].body).toEqual({
        interventionUid: OAK_GROVE.uid,
        prjid: MAIN_PROJECT.uid,
        field: 'description',
        value: 'Checked by E2E.',
      })
    })

    test('Escape cancels the description edit: nothing is sent and the old text stays', async ({
      page,
      api,
    }) => {
      mockInterventionsPage(api)
      await openList(page)

      await startDescriptionEdit(page)
      const box = page.getByPlaceholder('Add description...')
      await box.fill('Not saved.')
      await box.press('Escape')

      await expect(box).toBeHidden()
      await expect(page.getByText(OAK_GROVE.description)).toBeVisible()
      // Opening it again starts from the saved text, not the typed one.
      await startDescriptionEdit(page)
      await expect(box).toHaveValue(OAK_GROVE.description)
      expect(api.calls.filter(call => call.method === 'PUT')).toEqual([])
    })

    test('an owner changes a species count', async ({ page, api }) => {
      mockInterventionsPage(api)
      const [oak] = OAK_GROVE.species
      const speciesPath = `interventions/${OAK_GROVE.uid}/${MAIN_PROJECT.uid}/${oak.uid}`
      // The controller returns `{ success, message, data }` with no
      // statusCode, so the interceptor wraps it.
      api.put(
        speciesPath,
        ok({
          success: true,
          message: 'Intervention species updated successfully',
          data: {},
        }),
      )
      await openList(page)

      // The species cards keep the list's order, oak first. The edit buttons
      // have only a title, the same on every card.
      await page.getByRole('button', { name: 'Edit species' }).first().click()
      await expect(
        page.getByRole('heading', { name: 'Edit Species' }),
      ).toBeVisible()
      // The "Species Count" label is not tied to its input, and the modal is a
      // plain div with no dialog role to scope to. The count is the page's
      // only number input (a spinbutton); a second one fails strict mode.
      await page.getByRole('spinbutton').fill('90')
      await page.getByRole('button', { name: 'Save Changes' }).click()

      await expect(
        page.getByRole('heading', { name: 'Edit Species' }),
      ).toBeHidden()
      const saves = api.callsTo('PUT', speciesPath)
      expect(saves).toHaveLength(1)
      expect(saves[0].body).toEqual({
        speciesCount: 90,
        scientificSpeciesId: oak.scientificSpeciesId,
      })
      await expect(page.getByText('90', { exact: true })).toBeVisible()
    })

    test('an owner deletes an intervention, and the list is fetched again without it', async ({
      page,
      api,
    }) => {
      let rows = [...INTERVENTIONS]
      mockInterventionsPage(api)
      api.get(LIST_PATH, req => interventionListReply(rows)(req))
      const deletePath = `interventions/${MAIN_PROJECT.uid}/${OAK_GROVE.uid}`
      api.delete(deletePath, () => {
        rows = rows.filter(row => row.uid !== OAK_GROVE.uid)
        return ok({
          success: true,
          message: 'Intervention deleted successfully',
        })
      })
      await openList(page)

      await page.getByRole('button', { name: 'Delete', exact: true }).click()
      await expect(
        page.getByRole('heading', { name: 'Delete Intervention' }),
      ).toBeVisible()
      const loadsBefore = listCalls(api).length
      await page.getByRole('button', { name: 'Delete Intervention' }).click()

      await expect(
        page.getByRole('heading', { name: 'Delete Intervention' }),
      ).toBeHidden()
      expect(api.callsTo('DELETE', deletePath)).toHaveLength(1)
      await expect
        .poll(() => listCalls(api).length)
        .toBeGreaterThan(loadsBefore)
      await expect(card(page, OAK_GROVE.hid)).toBeHidden()
      await expect(card(page, HEDGE_ROW.hid)).toBeVisible()
      // Nothing is selected after a delete, and the deep link is dropped.
      await expect(
        page.getByRole('heading', { name: 'Select an Intervention' }),
      ).toBeVisible()
      await expect(page).toHaveURL(LIST_PAGE)
    })

    // `handleDelete` in InterventionDetails.tsx reads the DELETE result: a
    // refused delete toasts the server's message and keeps the dialog open.
    // Only a success closes it and refetches the list.
    test('a refused delete shows the error and keeps the intervention open', async ({
      page,
      api,
    }) => {
      mockInterventionsPage(api)
      const deletePath = `interventions/${MAIN_PROJECT.uid}/${OAK_GROVE.uid}`
      const message = 'E2E delete failed with 500'
      api.delete(deletePath, fail(500, message))
      await openList(page)

      await page.getByRole('button', { name: 'Delete', exact: true }).click()
      const loadsBefore = listCalls(api).length
      await page.getByRole('button', { name: 'Delete Intervention' }).click()

      await expect(page.getByText(message)).toBeVisible()
      expect(api.callsTo('DELETE', deletePath)).toHaveLength(1)
      // Still open, and "Delete Intervention" can be pressed again.
      await expect(
        page.getByRole('heading', { name: 'Delete Intervention' }),
      ).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Delete Intervention' }),
      ).toBeEnabled()
      expect(listCalls(api)).toHaveLength(loadsBefore)

      // The open dialog hides the page from the accessibility tree, so close
      // it before reading the detail pane.
      await page.getByRole('button', { name: 'Cancel' }).click()
      await expect(
        page.getByRole('heading', { name: 'Delete Intervention' }),
      ).toBeHidden()
      await expect(detailHid(page, OAK_GROVE)).toBeVisible()
      await expect(card(page, OAK_GROVE.hid)).toBeVisible()
    })

    // The server lets only owner and admin make this edit, while the inline
    // edit shows for every role, so a contributor meets this every time.
    // `handleFieldUpdate` in InterventionDetails.tsx reads the PUT result and
    // throws on a refusal; `EditableField` then shows a browser alert and
    // keeps the editor open. This was #1167 (it used to toast success).
    test('a refused description edit says it failed', async ({ page, api }) => {
      mockSession(api, {
        projects: [{ ...MAIN_PROJECT, userRole: 'contributor' }],
      })
      mockInterventionsPage(api)
      const editPath = `interventions/${OAK_GROVE.uid}/${MAIN_PROJECT.uid}`
      api.put(editPath, fail(403, 'Forbidden'))
      // The failure is a native alert(), not a toast, so read it here.
      const alerts: string[] = []
      page.on('dialog', dialog => {
        alerts.push(dialog.message())
        void dialog.accept()
      })
      await openList(page)

      await startDescriptionEdit(page)
      const box = page.getByPlaceholder('Add description...')
      await box.fill('Checked by E2E.')
      await descriptionSaveButton(page).click()
      await expect.poll(() => api.callsTo('PUT', editPath).length).toBe(1)

      await expect.poll(() => alerts).toEqual(['Save failed. Please try again.'])
      // The editor stays open with the typed text, so nothing is lost.
      await expect(box).toBeVisible()
      await expect(box).toHaveValue('Checked by E2E.')
      await expect(
        page.getByText('Intervention updated successfully'),
      ).toBeHidden()
    })

    test('owners can edit and delete interventions and species', async ({
      page,
      api,
    }) => {
      mockInterventionsPage(api)
      await openList(page)

      await expect(
        page.getByRole('button', { name: 'Edit', exact: true }),
      ).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Delete', exact: true }),
      ).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Edit species' }),
      ).toHaveCount(2)
    })

    // Not an observer: the server lets only owner, admin and contributor read
    // this list (`@ProjectRoles` on `GET interventions/projects/:id`), so an
    // observer never gets this far. A contributor is the role that can see
    // the detail without these buttons.
    test('a contributor sees no Edit, Delete or species edit buttons', async ({
      page,
      api,
    }) => {
      mockSession(api, {
        projects: [{ ...MAIN_PROJECT, userRole: 'contributor' }],
      })
      mockInterventionsPage(api)
      await openList(page)

      await expect(
        page.getByRole('heading', { name: 'Species Planted (2)' }),
      ).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Edit', exact: true }),
      ).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Delete', exact: true }),
      ).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Edit species' }),
      ).toHaveCount(0)
    })
  })

  test.describe('bulk edits', () => {
    test('bulk start date update sends both intervention uids in one request', async ({
      page,
      api,
    }) => {
      mockInterventionsPage(api)
      const bulkPath = `${LIST_PATH}/start-date/bulk`
      api.put(
        bulkPath,
        ok({
          success: true,
          message: 'Bulk start date update applied successfully',
          data: { updatedCount: 2 },
        }),
      )
      await openList(page)

      await selectForBulk(page, [OAK_GROVE, HEDGE_ROW])
      // Bulk edits take one type at a time, so the single tree is locked out.
      await expect(card(page, LONE_OAK.hid)).toHaveAttribute(
        'title',
        'Bulk edit requires same intervention type',
      )

      await page.getByRole('button', { name: 'Edit date' }).click()
      await expect(
        page.getByRole('heading', {
          name: 'Edit Start Date (2 interventions)',
        }),
      ).toBeVisible()
      // The label is not tied to the input; it is the page's only date input.
      await page.locator('input[type="date"]').fill('2026-05-01')
      const loadsBefore = listCalls(api).length
      await page.getByRole('button', { name: 'Update 2 Interventions' }).click()

      await expect(
        page.getByRole('heading', { name: /^Edit Start Date/ }),
      ).toBeHidden()
      const saves = api.callsTo('PUT', bulkPath)
      expect(saves).toHaveLength(1)
      expect(saves[0].body).toEqual({
        interventionUids: [OAK_GROVE.uid, HEDGE_ROW.uid],
        interventionStartDate: '2026-05-01',
      })
      // Selection mode ends and the list is fetched again.
      await expect(
        page.getByRole('button', { name: 'Select', exact: true }),
      ).toBeVisible()
      await expect
        .poll(() => listCalls(api).length)
        .toBeGreaterThan(loadsBefore)
    })

    test('assigning a site sends one edit per intervention', async ({
      page,
      api,
    }) => {
      mockInterventionsPage(api)
      const editPath = (row: InterventionRow) =>
        `interventions/${row.uid}/${MAIN_PROJECT.uid}/edit`
      api
        .put(editPath(OAK_GROVE), SITE_EDITED)
        .put(editPath(HEDGE_ROW), SITE_EDITED)
      await openList(page)

      await selectForBulk(page, [OAK_GROVE, HEDGE_ROW])
      await page.getByRole('button', { name: 'Assign site' }).click()
      await expect(
        page.getByRole('heading', { name: 'Assign Site (2 interventions)' }),
      ).toBeVisible()
      await page.getByRole('combobox').selectOption({ label: EAST_SITE.name })
      const loadsBefore = listCalls(api).length
      await page.getByRole('button', { name: 'Update 2 Interventions' }).click()

      await expect(
        page.getByRole('heading', { name: /^Assign Site/ }),
      ).toBeHidden()
      for (const row of [OAK_GROVE, HEDGE_ROW]) {
        const saves = api.callsTo('PUT', editPath(row))
        expect(saves).toHaveLength(1)
        expect(saves[0].body).toEqual({ siteUid: EAST_SITE.uid })
      }
      // Selection mode ends and the list is fetched again.
      await expect(
        page.getByRole('button', { name: 'Select', exact: true }),
      ).toBeVisible()
      await expect
        .poll(() => listCalls(api).length)
        .toBeGreaterThan(loadsBefore)
    })

    test('cancelling "Assign site" sends nothing, keeps the selection and resets the picker', async ({
      page,
      api,
    }) => {
      mockInterventionsPage(api)
      await openList(page)

      await selectForBulk(page, [OAK_GROVE, HEDGE_ROW])
      await page.getByRole('button', { name: 'Assign site' }).click()
      await page.getByRole('combobox').selectOption({ label: EAST_SITE.name })
      await page.getByRole('button', { name: 'Cancel' }).click()

      await expect(
        page.getByRole('heading', { name: /^Assign Site/ }),
      ).toBeHidden()
      await expect(page.getByText('2 selected')).toBeVisible()
      // Opened again, the old pick is gone, so it cannot be applied by mistake.
      await page.getByRole('button', { name: 'Assign site' }).click()
      await expect(
        page.getByRole('button', { name: 'Update 2 Interventions' }),
      ).toBeDisabled()
      expect(api.calls.filter(call => call.method === 'PUT')).toEqual([])
    })

    test('a site assignment that fails for one intervention names it', async ({
      page,
      api,
    }) => {
      mockInterventionsPage(api)
      const editPath = (row: InterventionRow) =>
        `interventions/${row.uid}/${MAIN_PROJECT.uid}/edit`
      api
        .put(editPath(OAK_GROVE), SITE_EDITED)
        .put(editPath(HEDGE_ROW), fail(404, 'Intervention not found'))
      await openList(page)

      await selectForBulk(page, [OAK_GROVE, HEDGE_ROW])
      await page.getByRole('button', { name: 'Assign site' }).click()
      await page.getByRole('combobox').selectOption({ label: EAST_SITE.name })
      await page.getByRole('button', { name: 'Update 2 Interventions' }).click()

      await expect(page.getByText('1 update failed')).toBeVisible()
      await expect(
        page.getByText(`${HEDGE_ROW.hid}: Intervention not found`),
      ).toBeVisible()
      // The modal stays open so the user can read it.
      await expect(
        page.getByRole('heading', { name: 'Assign Site (2 interventions)' }),
      ).toBeVisible()
      expect(api.callsTo('PUT', editPath(OAK_GROVE))).toHaveLength(1)
      expect(api.callsTo('PUT', editPath(HEDGE_ROW))).toHaveLength(1)
    })
  })

  test.describe('long and empty lists', () => {
    test('loading more interventions appends the next page without duplicates', async ({
      page,
      api,
    }) => {
      const rows = Array.from({ length: 25 }, (_, i) =>
        interventionRow({
          id: 100 + i,
          hid: `E2E2${String(i).padStart(3, '0')}`,
          type: 'fencing',
          treeCount: 0,
          startDate: '2026-02-01T00:00:00.000Z',
        }),
      )
      mockInterventionsPage(api, rows)
      // Page 2 starts one row early, as when a row shifts between requests,
      // so the last row of page 1 comes back a second time.
      api.get(LIST_PATH, req => {
        const page = Number(req.url.searchParams.get('page'))
        const slice = page === 1 ? rows.slice(0, 20) : rows.slice(19)
        return ok({
          intervention: slice,
          pagination: { total: 25, page, limit: 20, totalPages: 2 },
        })
      })

      await openList(page, rows[0])
      await expect(page.getByText('25 interventions')).toBeVisible()
      await page.getByText('Load more...').scrollIntoViewIfNeeded()

      await expect.poll(() => lastQuery(api)?.get('page')).toBe('2')
      await expect(page.getByText('Showing all 25 results')).toBeVisible()
      // Each card sits in a wrapper with the row's uid; counting those counts
      // rows, which a duplicate would push to 26.
      await expect(page.locator('[data-uid]')).toHaveCount(25)
    })

    test('an empty project offers "Create Intervention"', async ({
      page,
      api,
    }) => {
      mockInterventionsPage(api, [])
      mockNewInterventionPage(api)

      await page.goto(LIST_PAGE)
      await expect(
        page.getByRole('heading', { name: 'No Interventions Found' }),
      ).toBeVisible()
      // The same state shows if the list was never asked for, so check it was
      // sent. A failed request shows its own state (the next test).
      expect(listCalls(api).length).toBeGreaterThan(0)

      await page.getByRole('button', { name: 'Create Intervention' }).click()
      await expect(page).toHaveURL(
        `/project/${MAIN_PROJECT.uid}/new-intervention`,
      )
    })

    test('a failed load shows an error with Retry, not the empty state', async ({
      page,
      api,
    }) => {
      mockInterventionsPage(api)
      api.get(LIST_PATH, fail(500, 'Internal server error'))

      await page.goto(LIST_PAGE)
      await expect(
        page.getByRole('heading', { name: 'Error Loading Interventions' }),
      ).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'No Interventions Found' }),
      ).toBeHidden()
      await expect(
        page.getByRole('button', { name: 'Create Intervention' }),
      ).toBeHidden()

      // The server is back. The newest handler wins.
      mockInterventionsPage(api)
      const loadsBefore = listCalls(api).length
      await page.getByRole('button', { name: 'Retry' }).click()

      await expect
        .poll(() => listCalls(api).length)
        .toBeGreaterThan(loadsBefore)
      await expect(card(page, OAK_GROVE.hid)).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'Error Loading Interventions' }),
      ).toBeHidden()
    })
  })
})

/** Enters selection mode and ticks `rows`, checking the count as it goes. */
async function selectForBulk(page: Page, rows: InterventionRow[]) {
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  for (const row of rows) await card(page, row.hid).click()
  await expect(page.getByText(`${rows.length} selected`)).toBeVisible()
}

/**
 * The description's edit and save buttons are icon only, with no name or
 * title, so they are found by position inside the field. The edit button
 * shows on hover.
 */
function descriptionField(page: Page) {
  return page.locator('div.group').filter({ hasText: 'Description' })
}

async function startDescriptionEdit(page: Page) {
  const field = descriptionField(page)
  await field.hover()
  await field.getByRole('button').click()
}

/**
 * In edit mode the textarea's row holds two buttons: save, then cancel. The
 * row is the textarea's parent; a `has:` filter would also match every
 * ancestor and so every button on the page.
 */
function descriptionSaveButton(page: Page) {
  return page
    .getByPlaceholder('Add description...')
    .locator('xpath=..')
    .getByRole('button')
    .first()
}
