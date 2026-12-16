import type { Page } from '@playwright/test'

import { expect, test } from '../../test'
import {
  OAK_GROVE,
  mockInterventionsPage,
  mockNewInterventionPage,
} from '../../mocks/interventions'
import { MAIN_PROJECT } from '../../mocks/session'
import { mockSettingsPage } from '../../mocks/settings'
import { mockSitesPage } from '../../mocks/sites'
import { KNOWN_OAK, UNKNOWN_SHRUB, mockSpeciesPage } from '../../mocks/species'
import {
  SETTINGS_PAGE,
  SPECIES_PAGE,
  projectPage,
  signInAs,
  topBarButton,
} from './roles.shared'

// F12, part 3: which buttons and writes each role gets. See roles.shared.ts
// for the whole set of F12 files.
//
// Gates already covered elsewhere, not repeated here:
// - contributor sees no intervention Edit or Delete: interventions.spec.ts
// - contributor sees no Add Site: sites.spec.ts
// - observer gets a disabled New Intervention submit: new-intervention.spec.ts

test.use({ loggedIn: true })

const SITES_PAGE = projectPage('sites')
const INTERVENTIONS_PAGE = projectPage('intervention')
const NEW_INTERVENTION_PAGE = projectPage('new-intervention')

/**
 * Opens the interventions list and waits for the first one's detail. Until
 * then the empty detail panel has a "New Intervention" button of its own.
 */
async function openInterventions(page: Page) {
  await page.goto(INTERVENTIONS_PAGE)
  await expect(page.getByText(`HID: ${OAK_GROVE.hid}`)).toBeVisible()
}

test.describe('F12. What each role can see and do', () => {
  test.describe('owner and admin', () => {
    for (const role of ['owner', 'admin'] as const) {
      const who = role === 'owner' ? 'an owner' : 'an admin'

      test(`${who} sees Add Site on Sites and Bulk Upload on Interventions`, async ({
        page,
        api,
      }) => {
        signInAs(api, role)
        mockSitesPage(api)
        mockInterventionsPage(api)

        await page.goto(SITES_PAGE)
        await expect(topBarButton(page, 'Add Site')).toBeVisible()

        await openInterventions(page)
        await expect(topBarButton(page, 'Bulk Upload')).toBeVisible()
        await expect(topBarButton(page, 'New Intervention')).toBeVisible()
      })
    }
  })

  test.describe('owner', () => {
    test('an owner sees Delete project in the Danger zone', async ({
      page,
      api,
    }) => {
      signInAs(api, 'owner')
      mockSettingsPage(api)
      await page.goto(`${SETTINGS_PAGE}?tab=danger`)

      await expect(
        page.getByRole('button', { name: 'Delete project' }),
      ).toBeEnabled()
      await expect(
        page.getByText('Only the project owner can delete this project.'),
      ).toBeHidden()
    })
  })

  test.describe('admin', () => {
    // The server lets only the owner delete a project (`@ProjectRoles('owner')`
    // on `DELETE /projects/:id`), so an admin gets a note, not a button.
    test('an admin can save settings but sees no Delete project', async ({
      page,
      api,
    }) => {
      signInAs(api, 'admin')
      mockSettingsPage(api)
      await page.goto(SETTINGS_PAGE)

      await expect(page.getByLabel('Project name')).toHaveValue(
        MAIN_PROJECT.name,
      )
      await expect(page.getByLabel('Project name')).toBeEditable()
      await expect(
        page.getByRole('button', { name: 'Save changes' }),
      ).toBeEnabled()

      await page.getByRole('button', { name: 'Danger zone' }).click()
      await expect(
        page.getByText('Only the project owner can delete this project.'),
      ).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Delete project' }),
      ).toHaveCount(0)
    })
  })

  test.describe('contributor', () => {
    test.beforeEach(({ api }) => signInAs(api, 'contributor'))

    test('a contributor sees New Intervention but no Bulk Upload on Interventions', async ({
      page,
      api,
    }) => {
      mockInterventionsPage(api)
      await openInterventions(page)

      await expect(topBarButton(page, 'New Intervention')).toBeVisible()
      await expect(topBarButton(page, 'Bulk Upload')).toHaveCount(0)
    })

    test('a contributor may submit a new intervention', async ({
      page,
      api,
    }) => {
      mockNewInterventionPage(api)
      await page.goto(NEW_INTERVENTION_PAGE)

      await expect(
        page.getByRole('heading', { name: 'Create New Intervention' }),
      ).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Create Intervention' }),
      ).toBeEnabled()
      await expect(
        page.getByText(
          "You don't have permission to create interventions for this project.",
        ),
      ).toBeHidden()
    })

    // The server lets a contributor assign unknown species
    // (`POST .../assign-unknown`) but not add, edit or delete one.
    test('a contributor can pick unknown species to assign but cannot add species', async ({
      page,
      api,
    }) => {
      mockSpeciesPage(api)
      await page.goto(SPECIES_PAGE)

      await page.getByText(UNKNOWN_SHRUB.speciesName).click()
      await expect(
        page.getByRole('button', { name: 'Assign (1)' }),
      ).toBeEnabled()
      await expect(topBarButton(page, 'Add Species')).toHaveCount(0)
    })
  })

  test.describe('observer', () => {
    test.beforeEach(({ api }) => signInAs(api, 'observer'))

    test('an observer can read species but not assign or add them', async ({
      page,
      api,
    }) => {
      mockSpeciesPage(api)
      await page.goto(SPECIES_PAGE)

      await expect(page.getByText(KNOWN_OAK.commonName)).toBeVisible()
      await expect(page.getByText(UNKNOWN_SHRUB.speciesName)).toBeVisible()
      await expect(page.getByRole('checkbox')).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^Assign/ })).toHaveCount(0)
      await expect(topBarButton(page, 'Add Species')).toHaveCount(0)
    })

    test('an observer sees no Bulk Upload on Interventions', async ({
      page,
      api,
    }) => {
      test.fail(
        true,
        '#1194: the top bar hides Bulk Upload from "contributor" only, so an observer gets it',
      )
      mockInterventionsPage(api)
      await openInterventions(page)

      await expect(topBarButton(page, 'Bulk Upload')).toHaveCount(0)
    })
  })
})
