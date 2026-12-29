import type { Page } from '@playwright/test'

import { expect, test } from '../../test'
import { mockOverview } from '../../mocks/overview'
import { mockSpeciesPage } from '../../mocks/species'
import {
  ADMIN_ENTRIES,
  OVERVIEW_PAGE,
  SPECIES_PAGE,
  expectNavEntries,
  navEntry,
  signInAs,
  sidebarNav,
} from './roles.shared'
import { topBarButton } from '../../helpers/top-bar'

// F12, part 1: which sidebar entries each role sees. See roles.shared.ts for
// the whole set of F12 files.

test.use({ loggedIn: true })

// Every project entry, in sidebar order: what an owner or admin sees.
const ALL_ENTRIES = [
  'Overview',
  'Sites',
  'Species',
  'Team',
  'Interventions',
  'Plots',
  'Bulk Upload',
  'Approvals',
  'Forms',
  'Devices',
  'Data Explorer',
  'Leaderboard',
  'Project settings',
  'Activity log',
]

// Shown to an observer today, though the server refuses the data (#1199).
const OBSERVER_REFUSED_ENTRIES = [
  'Sites',
  'Interventions',
  'Team',
  'Approvals',
  'Leaderboard',
]

const liveActivityButton = (page: Page) =>
  page.getByRole('button', { name: 'Live activity' })

/** Opens the overview and waits for the stat cards. */
async function openOverview(page: Page) {
  await page.goto(OVERVIEW_PAGE)
  await expect(
    page.getByRole('heading', { name: 'Trees Planted' }),
  ).toBeVisible()
}

test.describe('F12. What each role can see and do', () => {
  test.describe('owner and admin', () => {
    for (const role of ['owner', 'admin'] as const) {
      const who = role === 'owner' ? 'an owner' : 'an admin'

      test(`${who} sees every sidebar entry and the overview admin tools`, async ({
        page,
        api,
      }) => {
        signInAs(api, role)
        mockOverview(api)
        await openOverview(page)

        await expect(sidebarNav(page).getByRole('button')).toHaveText(
          ALL_ENTRIES,
        )
        await expect(topBarButton(page, 'Data Explorer')).toBeVisible()
        await expect(liveActivityButton(page)).toBeVisible()
      })
    }
  })

  test.describe('contributor', () => {
    test.beforeEach(({ api }) => signInAs(api, 'contributor'))

    test('a contributor sees the field entries and none of the admin ones', async ({
      page,
      api,
    }) => {
      mockOverview(api)
      await openOverview(page)

      await expectNavEntries(page, {
        shown: ['Overview', 'Sites', 'Species', 'Interventions', 'Leaderboard'],
        hidden: ['Team', 'Approvals', 'Forms', ...ADMIN_ENTRIES],
      })
      await expect(topBarButton(page, 'Data Explorer')).toHaveCount(0)
      await expect(liveActivityButton(page)).toHaveCount(0)
    })

    // Mismatch 3 in the flow plan. The top bar hides Bulk Upload from a
    // contributor and the server refuses `POST .../bulk` for one, but the
    // sidebar still lists it (it is not gated at all in DashboardSidebar.tsx).
    test('a contributor sees no Bulk Upload in the sidebar', async ({
      page,
      api,
    }) => {
      test.fail(
        true,
        '#1194: the sidebar lists Bulk Upload for every role, while the server allows only owner and admin',
      )
      mockOverview(api)
      await openOverview(page)

      await expect(navEntry(page, 'Interventions')).toBeVisible()
      await expect(navEntry(page, 'Bulk Upload')).toHaveCount(0)
    })
  })

  test.describe('observer', () => {
    test.beforeEach(({ api }) => signInAs(api, 'observer'))

    // Opened on Species, one of the few pages whose data the server gives an
    // observer. The overview's KPIs are refused (#1199).
    test('an observer sees Species and Forms but none of the admin entries', async ({
      page,
      api,
    }) => {
      mockSpeciesPage(api)
      await page.goto(SPECIES_PAGE)

      await expectNavEntries(page, {
        shown: ['Overview', 'Species', 'Forms'],
        hidden: ADMIN_ENTRIES,
      })
    })

    // Mismatch 1 in the flow plan. The sidebar shows these to an
    // observer, while the server refuses the data behind each one (and the
    // overview KPIs too). Either the web hides them, as the fixme loop below
    // proposes, or the server opens them up and these become "loads the
    // data" tests.

    // Today's answer, kept as a guard so a change either way goes red. Change
    // it with the #1199 decision.
    test('an observer is offered the entries whose data the server refuses them', async ({
      page,
      api,
    }) => {
      mockSpeciesPage(api)
      await page.goto(SPECIES_PAGE)

      await expectNavEntries(page, {
        shown: OBSERVER_REFUSED_ENTRIES,
        hidden: [],
      })
    })

    for (const name of OBSERVER_REFUSED_ENTRIES) {
      test(`an observer is not offered ${name}, which the server refuses them`, async ({
        page,
        api,
      }) => {
        test.fixme(
          true,
          `#1199: should observers read this data (change the server) or not see ${name} (change the web)?`,
        )
        mockSpeciesPage(api)
        await page.goto(SPECIES_PAGE)

        await expect(navEntry(page, 'Species')).toBeVisible()
        await expect(navEntry(page, name)).toHaveCount(0)
      })
    }

    // Not part of #1199: Bulk Upload is a write, and the server allows only
    // owner and admin. The sidebar has no gate and the top bar hides it from
    // a contributor only.
    test('an observer is not offered Bulk Upload in the sidebar', async ({
      page,
      api,
    }) => {
      test.fail(
        true,
        '#1194: the sidebar lists Bulk Upload for every role, while the server allows only owner and admin',
      )
      mockSpeciesPage(api)
      await page.goto(SPECIES_PAGE)

      await expect(navEntry(page, 'Species')).toBeVisible()
      await expect(navEntry(page, 'Bulk Upload')).toHaveCount(0)
    })
  })
})
