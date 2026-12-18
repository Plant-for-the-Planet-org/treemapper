import type { Page } from '@playwright/test'

import { expect, test } from '../../test'
import { fail, ok } from '../../helpers/envelope'
import { mockOverview } from '../../mocks/overview'
import { MAIN_PROJECT } from '../../mocks/session'
import { mockSettingsPage } from '../../mocks/project-settings'
import { TEAM_PATH, mockTeamPage } from '../../mocks/team'
import {
  OVERVIEW_PAGE,
  SETTINGS_PAGE,
  navEntry,
  projectPage,
  signInAs,
} from './roles.shared'
import { topBarButton } from '../../helpers/top-bar'

// F12, part 2: what a role gets when it opens a page, whether the web refuses
// it or the server refuses the page's data. See roles.shared.ts for the whole
// set of F12 files.

test.use({ loggedIn: true })

const APPROVALS_PAGE = projectPage('approvals')
const TEAM_PAGE = projectPage('team')

const PROJECT_PATH = `projects/${MAIN_PROJECT.uid}`
const REVIEW_QUEUE_PATH = `approval-board/projects/${MAIN_PROJECT.uid}/queue`

// What ProjectPermissionsGuard answers when the role is not on the route.
const REFUSAL =
  'You need one of these roles: owner, admin or a matching extra permission to access this resource'

// The pages that refuse a non-admin themselves, with the heading they show.
const GATED_PAGES = [
  { subpage: 'dataexplore', heading: 'You do not have access' },
  {
    subpage: 'device-management',
    heading: 'You cannot open device management',
  },
  { subpage: 'activity', heading: 'You cannot open the activity log' },
]

// The heading of any of those refusals, to check a page shows none of them.
const refusalHeading = (page: Page) =>
  page.getByRole('heading', { name: /You do not have access|You cannot open/ })

// A card on the overview, found by its title.
const statCard = (page: Page, title: string) =>
  page.locator('[data-slot="card"]', {
    has: page.getByRole('heading', { name: title }),
  })

test.describe('F12. What each role can see and do', () => {
  test.describe('contributor', () => {
    test.beforeEach(({ api }) => signInAs(api, 'contributor'))

    test('"Go to project overview" leaves the Data Explorer refusal', async ({
      page,
      api,
    }) => {
      mockOverview(api)
      await page.goto(projectPage('dataexplore'))

      await page.getByRole('button', { name: 'Go to project overview' }).click()

      await expect(page).toHaveURL(OVERVIEW_PAGE)
      await expect(
        page.getByRole('heading', { name: 'Trees Planted' }),
      ).toBeVisible()
    })

    // Settings, Approvals and Team have no page gate (mismatch 6). Until that
    // is settled, the tests below hold what a contributor gets today when the
    // server refuses the page's data. The role alone hides Save, Delete and
    // Invite, so each test also checks what the refusal itself leaves on
    // screen. A refused call does not throw, so Settings and Team show no
    // error: just an empty form or list. Whether they should show a
    // permission message instead is part of open question 1 (#1195); change
    // these tests with that decision. They are also the guards for the fixme
    // loop below: each checks there is no refusal panel, so adding a page
    // gate turns them red.

    test('a contributor who opens Settings gets an empty, read-only form when the project read is refused', async ({
      page,
      api,
    }) => {
      mockSettingsPage(api)
      api.get(PROJECT_PATH, fail(403, REFUSAL))
      const refused = page.waitForResponse(r =>
        new URL(r.url()).pathname.endsWith(`/${PROJECT_PATH}`),
      )
      await page.goto(`${SETTINGS_PAGE}?tab=danger`)
      expect((await refused).status()).toBe(403)

      await expect(
        page.getByText('Only the project owner can delete this project.'),
      ).toBeVisible()
      await expect(refusalHeading(page)).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Delete project' }),
      ).toHaveCount(0)

      await page.getByRole('button', { name: 'General settings' }).click()
      // The refused read fills nothing in, and no message says why.
      await expect(page.getByLabel('Project name')).toHaveValue('')
      await expect(page.getByLabel('Project slug')).toHaveValue('')
      await expect(
        page.getByText('Failed to load project details'),
      ).toHaveCount(0)
      await expect(page.getByLabel('Project name')).toBeDisabled()
      await expect(
        page.getByRole('button', { name: 'Save changes' }),
      ).toBeDisabled()
    })

    test('a contributor who opens Approvals sees the refusal as a toast', async ({
      page,
      api,
    }) => {
      api.get(/^approval-board\//, fail(403, REFUSAL))
      await page.goto(APPROVALS_PAGE)

      // StrictMode mounts the board twice in dev, so dev shows two identical
      // toasts and a production build one. Either way the server's words show.
      await expect(
        page.getByRole('alert').filter({ hasText: REFUSAL }).first(),
      ).toBeVisible()
      await expect(refusalHeading(page)).toHaveCount(0)
      expect(api.callsTo('GET', REVIEW_QUEUE_PATH).length).toBeGreaterThan(0)
    })

    test('a contributor who opens Team sees no members and cannot invite when the member list is refused', async ({
      page,
      api,
    }) => {
      mockTeamPage(api)
      api.get(TEAM_PATH, fail(403, REFUSAL))
      await page.goto(TEAM_PAGE)

      // "No members found." only shows once the load has finished, so this
      // also waits for the refused call. The page shows no error for it.
      await expect(page.getByText('No members found.')).toBeVisible()
      await expect(page.getByText('0 members')).toBeVisible()
      await expect(refusalHeading(page)).toHaveCount(0)
      expect(api.callsTo('GET', TEAM_PATH).length).toBeGreaterThan(0)

      await topBarButton(page, 'Invite User').click()

      await expect(
        page.getByText('You do not have permission to invite users.'),
      ).toBeVisible()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(api.calls.filter(c => c.method !== 'GET')).toEqual([])
    })

    for (const { name, subpage } of [
      { name: 'Settings', subpage: 'settings' },
      { name: 'Approvals', subpage: 'approvals' },
      { name: 'Team', subpage: 'team' },
    ]) {
      // Mismatch 6: the page renders and its data call is refused, where the
      // Data Explorer, Devices and Activity log show a refusal instead. This
      // is the proposed answer; the three tests above hold today's.
      test(`a contributor who opens ${name} by URL gets a refusal panel`, async ({
        page,
      }) => {
        test.fixme(
          true,
          `Open question 1 in docs/e2e-user-flows.md (#1195): should ${name} get a page gate like the Data Explorer? Today it renders and the server refuses its data`,
        )
        await page.goto(projectPage(subpage))

        await expect(refusalHeading(page)).toBeVisible()
      })
    }
  })

  test.describe('observer', () => {
    test.beforeEach(({ api }) => signInAs(api, 'observer'))

    test('an observer can read the forms list', async ({ page, api }) => {
      // An empty list, not an error: a refused call shows "Try again" instead.
      api.get(`projects/${MAIN_PROJECT.uid}/forms`, ok([]))
      await page.goto(projectPage('forms'))

      await expect(
        page.getByRole('heading', { name: 'No forms yet' }),
      ).toBeVisible()
    })

    // The sixth page in #1199. The overview's stat cards read
    // `analytics/project-kpis`, and the map reads the interventions and sites
    // maps; the server refuses an observer all three. Both tests below mock
    // the server as it answers today.
    //
    // The first holds what the web does today, as a guard so a change either
    // way goes red: the cards render and show 0, with no sign the server
    // refused them. The second (fixme), like the loop above, proposes the web
    // answer (no stat cards); if the server opens up instead, it becomes a
    // "shows the KPIs" test. Change both with the decision.
    test('an observer sees the overview stat cards at 0 when the server refuses the KPIs', async ({
      page,
      api,
    }) => {
      api
        .get(/^analytics\/project-kpis\/[^/]+$/, fail(403, REFUSAL))
        .get(/^interventions\/[^/]+\/map\/all$/, fail(403, REFUSAL))
        .get(/^projects\/[^/]+\/sites\/map$/, fail(403, REFUSAL))
      await page.goto(OVERVIEW_PAGE)

      await expect(
        statCard(page, 'Trees Planted').getByText('0', { exact: true }),
      ).toBeVisible()
      expect(
        api.callsTo('GET', `analytics/project-kpis/${MAIN_PROJECT.uid}`).length,
      ).toBeGreaterThan(0)
    })

    test('an observer is not shown the overview KPIs, which the server refuses them', async ({
      page,
      api,
    }) => {
      test.fixme(
        true,
        '#1199: should observers read the overview KPIs (change the server) or not be shown them (change the web)?',
      )
      api
        .get(/^analytics\/project-kpis\/[^/]+$/, fail(403, REFUSAL))
        .get(/^interventions\/[^/]+\/map\/all$/, fail(403, REFUSAL))
        .get(/^projects\/[^/]+\/sites\/map$/, fail(403, REFUSAL))
      await page.goto(OVERVIEW_PAGE)

      await expect(navEntry(page, 'Overview')).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'Trees Planted' }),
      ).toHaveCount(0)
    })
  })

  test.describe('contributor and observer', () => {
    for (const role of ['contributor', 'observer'] as const) {
      const who = role === 'observer' ? 'an observer' : 'a contributor'

      for (const { subpage, heading } of GATED_PAGES) {
        // No data call is made: the API mock fails the test on any call it
        // does not know, and only the bootstrap is mocked here.
        test(`${who} who opens /${subpage} gets "${heading}"`, async ({
          page,
          api,
        }) => {
          signInAs(api, role)
          await page.goto(projectPage(subpage))

          await expect(
            page.getByRole('heading', { name: heading }),
          ).toBeVisible()
        })
      }
    }
  })
})
