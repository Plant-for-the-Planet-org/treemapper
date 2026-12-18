import type { Page } from '@playwright/test'
import type { ApiMock } from '../../api-mock'

import { expect, test } from '../../test'
import { ok } from '../../helpers/envelope'
import {
  mockInterventionsPage,
  mockNewInterventionPage,
} from '../../mocks/interventions'
import { MAIN_PROJECT, WORKSPACE, mockSession } from '../../mocks/session'
import { mockSettingsPage } from '../../mocks/project-settings'
import { mockSitesPage } from '../../mocks/sites'
import { KNOWN_OAK, UNKNOWN_SHRUB, mockSpeciesPage } from '../../mocks/species'
import {
  type Role,
  SETTINGS_PAGE,
  SPECIES_PAGE,
  openInterventions,
  projectPage,
  signInAs,
} from './roles.shared'
import { topBarButton } from '../../helpers/top-bar'

// F12, part 3: which buttons and writes each role gets. See roles.shared.ts
// for the whole set of F12 files.
//
// Gates already covered elsewhere, not repeated here:
// - contributor sees no intervention Edit or Delete: interventions.spec.ts
// - contributor sees no Add Site: sites.spec.ts
// - observer gets a disabled New Intervention submit: new-intervention.spec.ts

test.use({ loggedIn: true })

const SITES_PAGE = projectPage('sites')
const NEW_INTERVENTION_PAGE = projectPage('new-intervention')

// The settings page treats a project as a platform project by its
// workspace's slug alone (`isPlatformWorkspace` in settings/page.tsx).
const PLATFORM_SLUG = 'platform-projects'

// The banners the settings page shows on a platform project. Matched as
// substrings: each is one sentence of a longer notice.
const READ_ONLY_NOTICE =
  'This project belongs to the platform workspace, so its settings are read-only.'
const EDIT_IN_REVIEW_NOTICE =
  'You can edit them only while the project is in review.'
const OWNER_ONLY_NOTICE = 'Only the platform workspace owner can change them.'
const IN_REVIEW_NOTICE =
  'This project is in review, so you can edit its settings.'

/**
 * The bootstrap and settings loads for the main project in the platform
 * workspace. The workspace keeps WORKSPACE's uid, so the project layout never
 * switches workspaces (no `POST workspace/primary`). `workspaceRole` is the
 * user's role in that workspace (default: a plain member); `status` is the
 * project's (`project_status` on the server, default `active`).
 */
function mockPlatformProject(
  api: ApiMock,
  {
    role,
    workspaceRole = 'member',
    status = 'active',
  }: { role: Role; workspaceRole?: string; status?: string },
) {
  const project = {
    ...MAIN_PROJECT,
    userRole: role,
    workspace: { ...MAIN_PROJECT.workspace, slug: PLATFORM_SLUG },
  }
  mockSession(api, { projects: [project] })
  // The newest handler wins: the platform workspace in place of WORKSPACE.
  api.get(
    'projects',
    ok({
      projects: [project],
      workspaces: [
        { ...WORKSPACE, slug: PLATFORM_SLUG, userRole: workspaceRole },
      ],
    }),
  )
  // `status` is not on the project type, only on the server's row.
  const withStatus = { ...project, status }
  mockSettingsPage(api, { projects: [withStatus] })
}

const projectNameInput = (page: Page) => page.getByLabel('Project name')
const saveButton = (page: Page) =>
  page.getByRole('button', { name: 'Save changes' })

/** Opens General settings and waits for the project read to fill the form. */
async function openSettings(page: Page) {
  await page.goto(SETTINGS_PAGE)
  await expect(projectNameInput(page)).toHaveValue(MAIN_PROJECT.name)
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
      mockInterventionsPage(api)
      await openInterventions(page)
      test.fail(
        true,
        '#1194: the top bar hides Bulk Upload from "contributor" only, so an observer gets it',
      )
      await expect(topBarButton(page, 'Bulk Upload')).toHaveCount(0)
    })
  })

  // A project in the platform workspace is read-only for its own owner and
  // admin, except while it is in review; the platform workspace owner may
  // change it at any time. The server holds the same rule
  // (`assertCanChangePlatformSettings` on `PATCH` and `DELETE /projects/:id`).
  test.describe('platform workspace settings', () => {
    for (const role of ['owner', 'admin'] as const) {
      const who = role === 'owner' ? 'an owner' : 'an admin'

      test(`${who} gets read-only settings while the project is not in review`, async ({
        page,
        api,
      }) => {
        mockPlatformProject(api, { role })
        await openSettings(page)

        await expect(page.getByText(READ_ONLY_NOTICE)).toBeVisible()
        await expect(page.getByText(EDIT_IN_REVIEW_NOTICE)).toBeVisible()
        await expect(projectNameInput(page)).toBeDisabled()
        await expect(saveButton(page)).toBeDisabled()
      })

      test(`${who} can save settings while the project is in review`, async ({
        page,
        api,
      }) => {
        mockPlatformProject(api, { role, status: 'in_review' })
        await openSettings(page)

        await expect(page.getByText(IN_REVIEW_NOTICE)).toBeVisible()
        await expect(projectNameInput(page)).toBeEditable()
        await expect(saveButton(page)).toBeEnabled()
        await expect(page.getByText(READ_ONLY_NOTICE)).toHaveCount(0)
      })
    }

    // The server refuses the delete too while the project is locked.
    test('an owner gets no Delete project while the project is not in review', async ({
      page,
      api,
    }) => {
      mockPlatformProject(api, { role: 'owner' })
      await page.goto(`${SETTINGS_PAGE}?tab=danger`)

      await expect(page.getByText(READ_ONLY_NOTICE)).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Delete project' }),
      ).toHaveCount(0)
    })

    test('the platform workspace owner can save settings while the project is not in review', async ({
      page,
      api,
    }) => {
      mockPlatformProject(api, { role: 'admin', workspaceRole: 'owner' })
      await openSettings(page)

      await expect(projectNameInput(page)).toBeEditable()
      await expect(saveButton(page)).toBeEnabled()
      await expect(page.getByText(READ_ONLY_NOTICE)).toHaveCount(0)
      await expect(page.getByText(IN_REVIEW_NOTICE)).toHaveCount(0)
    })

    test('a contributor is told only the platform workspace owner can change settings', async ({
      page,
      api,
    }) => {
      mockPlatformProject(api, { role: 'contributor', status: 'in_review' })
      await openSettings(page)

      await expect(page.getByText(READ_ONLY_NOTICE)).toBeVisible()
      await expect(page.getByText(OWNER_ONLY_NOTICE)).toBeVisible()
      await expect(projectNameInput(page)).toBeDisabled()
      await expect(saveButton(page)).toBeDisabled()
    })
  })
})
