import type { Page } from '@playwright/test'
import type { ApiMock } from '../../api-mock'

import { expect } from '../../test'
import { OAK_GROVE } from '../../mocks/interventions'
import { MAIN_PROJECT, mockSession } from '../../mocks/session'

// Shared by the F12 specs in this folder. Not a spec: Playwright only runs
// files named `*.spec.ts`, so nothing here is picked up as a test. Only what
// two or more of them use lives here; the rest stays at the top of the spec
// that needs it.
//
// F12 in docs/e2e-user-flows.md: what each project role sees in the web app.
// These are UI gates only. The server's own rules (the real boundary) belong
// in Supertest in apps/server, and workspace roles and superadmins are out of
// scope. The one exception is the platform workspace owner in
// roles-actions.spec.ts, because the settings page's platform rule turns on
// it. The user here owns no workspace (`workspace/my` is empty), so the
// sidebar never shows the Workspace entry.
//
// One file per question:
// - roles-sidebar.spec.ts: which nav entries each role sees
// - roles-page-access.spec.ts: what a role gets when it opens a page
// - roles-actions.spec.ts: which buttons and writes each role gets
// - roles-unknown.spec.ts: a role the web does not know

export const projectPage = (subpage: string) =>
  `/project/${MAIN_PROJECT.uid}/${subpage}`

export const OVERVIEW_PAGE = projectPage('overview')
export const SPECIES_PAGE = projectPage('species')
export const SETTINGS_PAGE = projectPage('settings')
export const INTERVENTIONS_PAGE = projectPage('intervention')

// Owner and admin only, in the sidebar and on the page.
export const ADMIN_ENTRIES = [
  'Plots',
  'Devices',
  'Data Explorer',
  'Project settings',
  'Activity log',
]

export type Role = 'owner' | 'admin' | 'contributor' | 'observer'

/**
 * The bootstrap, with the main project held in `role`. `null` and any other
 * string stand for a role the web does not know.
 */
export function signInAs(api: ApiMock, role: Role | (string & {}) | null) {
  mockSession(api, {
    // The type says string, but nothing stops the server sending null.
    projects: [{ ...MAIN_PROJECT, userRole: role as string }],
  })
}

// The nav entries only: the project switcher and the user menu sit outside
// the sidebar's content area.
export const sidebarNav = (page: Page) =>
  page.locator('[data-slot="sidebar-content"]')

export const navEntry = (page: Page, name: string) =>
  sidebarNav(page).getByRole('button', { name, exact: true })

/** Checks the named entries are in the sidebar and the others are not. */
export async function expectNavEntries(
  page: Page,
  { shown, hidden }: { shown: string[]; hidden: string[] },
) {
  for (const name of shown) await expect(navEntry(page, name)).toBeVisible()
  for (const name of hidden) await expect(navEntry(page, name)).toHaveCount(0)
}

// The top bar has no landmark of its own. Scoped to `main` because the
// sidebar has entries with the same names (Bulk Upload, Data Explorer).
export const topBarButton = (page: Page, name: string) =>
  page.getByRole('main').getByRole('button', { name, exact: true })

/**
 * Opens the interventions list (`mockInterventionsPage`) and waits for the
 * first one's detail. Until then the empty detail panel has a "New
 * Intervention" button of its own.
 */
export async function openInterventions(page: Page) {
  await page.goto(INTERVENTIONS_PAGE)
  await expect(page.getByText(`HID: ${OAK_GROVE.hid}`)).toBeVisible()
}
