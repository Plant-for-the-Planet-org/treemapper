import { expect, test } from '../../test'
import { mockInterventionsPage } from '../../mocks/interventions'
import {
  ADMIN_ENTRIES,
  expectNavEntries,
  openInterventions,
  projectPage,
  signInAs,
} from './roles.shared'
import { topBarButton } from '../../helpers/top-bar'

// F12, part 4: a role the web does not know. See roles.shared.ts for the
// whole set of F12 files.

test.use({ loggedIn: true })

test.describe('F12. What each role can see and do', () => {
  // A role the web does not know: missing, or a string it has no rule for.
  // The server refuses such a member everything, so the web should offer no
  // more than it offers an observer.
  test.describe('unknown or empty role', () => {
    for (const role of [null, 'viewer']) {
      const who =
        role === null ? 'a member with no role' : `a member with role "${role}"`

      // The Data Explorer refusal makes no data call, so it is a quiet page to
      // read the sidebar from, and it names the role it saw.
      test(`${who} sees no admin entries and is refused the Data Explorer`, async ({
        page,
        api,
      }) => {
        signInAs(api, role)
        await page.goto(projectPage('dataexplore'))

        await expect(
          page.getByRole('heading', { name: 'You do not have access' }),
        ).toBeVisible()
        await expect(
          page.getByText(`Your role on this project is ${role ?? 'unknown'}.`),
        ).toBeVisible()
        await expectNavEntries(page, {
          shown: ['Overview'],
          hidden: ADMIN_ENTRIES,
        })
      })

      // Mismatch 2 in the flow plan: Team, Approvals and Forms are hidden
      // with `role !== 'contributor'` in DashboardSidebar.tsx, a deny list,
      // so any role that is not exactly "contributor" sees them.
      test(`${who} does not see Team, Approvals or Forms`, async ({
        page,
        api,
      }) => {
        test.fail(
          true,
          '#1196: the sidebar hides Team, Approvals and Forms only from "contributor", so an unknown or empty role sees them',
        )
        signInAs(api, role)
        await page.goto(projectPage('dataexplore'))

        await expectNavEntries(page, {
          shown: ['Overview'],
          hidden: ['Team', 'Approvals', 'Forms'],
        })
      })

      // The top bar's half of #1194: `canBulkUpload` is
      // `role !== 'contributor'` in DashboardTopBar.tsx, the same deny list,
      // so a role it does not know gets Bulk Upload like an observer does.
      test(`${who} sees no Bulk Upload on Interventions`, async ({
        page,
        api,
      }) => {
        signInAs(api, role)
        mockInterventionsPage(api)
        await openInterventions(page)

        // Here, not at the top: no passing test opens Interventions with
        // this role, so a failure above must still fail the test.
        test.fail(
          true,
          '#1194: the top bar hides Bulk Upload from "contributor" only, so an unknown or empty role gets it',
        )
        await expect(topBarButton(page, 'Bulk Upload')).toHaveCount(0)
      })
    }
  })
})
