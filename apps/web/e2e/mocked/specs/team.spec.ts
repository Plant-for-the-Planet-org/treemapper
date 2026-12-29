import type { Page } from '@playwright/test';

import { type MockReply, networkError } from '../api-mock';
import { fail, ok } from '../helpers/envelope';
import {
  ACCEPTED_INVITE,
  EXPIRED_INVITE,
  INVITE_TOKEN,
  PENDING_INVITE,
  mockInviteStatus,
} from '../mocks/invites';
import { mockOverview } from '../mocks/overview';
import { MAIN_PROJECT, mockSession } from '../mocks/session';
import {
  CONTRIBUTOR_MEMBER,
  OWNER_MEMBER,
  TEAM_PATH,
  invitationRow,
  // Renamed: `memberRow` below is the table row locator.
  memberRow as memberRecord,
  mockTeamPage,
  teamReply,
} from '../mocks/team';
import { expect, test } from '../test';

// F8 in docs/e2e-user-flows.md: an owner grows the team on
// `/project/<uid>/team`, and an invitee answers an email invite from `/`.

test.use({ loggedIn: true });

const TEAM_PAGE = `/project/${MAIN_PROJECT.uid}/team`;
const OVERVIEW_PAGE = `/project/${MAIN_PROJECT.uid}/overview`;
const INVITE_PAGE = `/?project-invite=${INVITE_TOKEN}`;

const INVITES_PATH = `projects/${MAIN_PROJECT.uid}/invites`;
const memberPath = (uid: string) =>
  `projects/${MAIN_PROJECT.uid}/members/${uid}`;
const ACCEPT_PATH = 'projects/invites/accept';
const DECLINE_PATH = 'projects/invites/decline';
const INVITE_STATUS_PATH = `projects/invites/${INVITE_TOKEN}/status`;

const NEW_INVITEE = 'new.planter@example.com';

const inviteDialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Invite member to the project' });
const userDialog = (page: Page) =>
  page.getByRole('dialog', { name: 'User details' });
const removeDialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Remove user' });
// A stat card has the same title, so the list is found by its subtitle.
const pendingInvitesCard = (page: Page) =>
  page.locator('[data-slot="card"]', { hasText: 'Awaiting response' });
// The table row of a member, found by the email shown under the name.
const memberRow = (page: Page, email: string) =>
  page.getByRole('row').filter({ hasText: email });

// ProjectInviteModal is a plain div, not a dialog, so it is found by its
// heading.
const inviteHeading = (page: Page) =>
  page.getByRole('heading', { name: 'Project Invitation' });
const acceptButton = (page: Page) =>
  page.getByRole('button', { name: 'Accept Invitation' });
const declineButton = (page: Page) =>
  page.getByRole('button', { name: 'Decline' });

async function openMember(page: Page, email: string) {
  await memberRow(page, email).click();
  await expect(userDialog(page)).toBeVisible();
}

// The role select has no label; it is the only combobox in the modal.
async function pickRole(page: Page, option: RegExp) {
  await userDialog(page).getByRole('combobox').click();
  await page.getByRole('option', { name: option }).click();
}

async function closeUserDialog(page: Page) {
  await userDialog(page).getByRole('button', { name: 'Close' }).click();
  await expect(userDialog(page)).toBeHidden();
}

test.describe('F8. Grow the team: invite, accept, change role', () => {
  test.describe('team page', () => {
    test.beforeEach(async ({ page, api }) => {
      mockSession(api);
      mockTeamPage(api);

      await page.goto(TEAM_PAGE);
      await expect(memberRow(page, CONTRIBUTOR_MEMBER.user.email)).toBeVisible();
    });

    test('an owner invites by email and the invite shows as pending', async ({
      page,
      api,
    }) => {
      // Once the invite is sent, the refetch lists it as pending.
      api
        .post(INVITES_PATH, ok({ email: NEW_INVITEE, role: 'admin' }))
        .get(TEAM_PATH, () =>
          teamReply({
            invitations: api.callsTo('POST', INVITES_PATH).length
              ? [invitationRow({ email: NEW_INVITEE, role: 'admin' })]
              : [],
          })
        );
      await expect(pendingInvitesCard(page)).toContainText(
        'No pending invitations.'
      );

      await page.getByRole('button', { name: 'Invite User' }).click();
      const dialog = inviteDialog(page);
      await dialog.getByLabel('Email address').fill(NEW_INVITEE);
      await dialog.getByLabel('Role').click();
      await page.getByRole('option', { name: 'Admin' }).click();
      await dialog.getByRole('button', { name: 'Send invitation' }).click();

      await expect(
        dialog.getByRole('heading', { name: 'Invitation sent!' })
      ).toBeVisible();
      const invites = api.callsTo('POST', INVITES_PATH);
      expect(invites).toHaveLength(1);
      expect(invites[0].body).toEqual({
        email: NEW_INVITEE,
        message: '',
        role: 'admin',
      });

      // The modal closes and the page refetches after 2s.
      await expect(dialog).toBeHidden();
      await expect(pendingInvitesCard(page)).toContainText(NEW_INVITEE);
      expect(api.callsTo('POST', INVITES_PATH)).toHaveLength(1);
    });

    test('the invite role list has no Owner', async ({ page }) => {
      await page.getByRole('button', { name: 'Invite User' }).click();
      await inviteDialog(page).getByLabel('Role').click();

      await expect(page.getByRole('option')).toHaveText([
        'Admin',
        'Contributor',
        'Observer',
      ]);
    });

    test('an invalid email shows an error and sends nothing', async ({
      page,
      api,
    }) => {
      await page.getByRole('button', { name: 'Invite User' }).click();
      const dialog = inviteDialog(page);
      const emailInput = dialog.getByLabel('Email address');
      // The input is type="email" and the form has no noValidate, so the
      // browser blocks a value with no "@" before the app sees it. A value
      // with no dot after the "@" passes the browser but fails the app's own
      // check, so that is the one used here.
      await emailInput.fill('planter@example');
      expect(
        await emailInput.evaluate(el => (el as HTMLInputElement).validity.valid)
      ).toBe(true);
      await dialog.getByRole('button', { name: 'Send invitation' }).click();

      await expect(dialog.getByText('Email address is invalid')).toBeVisible();
      expect(api.callsTo('POST', INVITES_PATH)).toHaveLength(0);
    });

    // A failed send toasts the message from the fetcher and leaves the form
    // as it was, so the owner can try again. The fetcher turns a network drop
    // into `statusCode: 0` with its own message (customFetch.ts).
    const inviteFailures: { name: string; reply: MockReply; message: string }[] =
      [
        {
          name: 'a 400',
          reply: fail(400, 'E2E invite refused'),
          message: 'E2E invite refused',
        },
        {
          name: 'a 500',
          reply: fail(500, 'E2E server fault'),
          message: 'E2E server fault',
        },
        {
          name: 'a network failure',
          reply: networkError(),
          message: 'Network error - please check your connection',
        },
      ];

    for (const { name, reply, message } of inviteFailures) {
      test(`${name} on "Send invitation" shows the error and lists no invite`, async ({
        page,
        api,
      }) => {
        // If the page ever refetched after a failed send, this reply would
        // list the invite, so the pending list check below would catch it.
        api
          .post(INVITES_PATH, reply)
          .get(TEAM_PATH, () =>
            teamReply({
              invitations: api.callsTo('POST', INVITES_PATH).length
                ? [invitationRow({ email: NEW_INVITEE, role: 'contributor' })]
                : [],
            })
          );
        const loadsBefore = api.callsTo('GET', TEAM_PATH).length;

        await page.getByRole('button', { name: 'Invite User' }).click();
        const dialog = inviteDialog(page);
        await dialog.getByLabel('Email address').fill(NEW_INVITEE);
        await dialog.getByRole('button', { name: 'Send invitation' }).click();

        await expect(page.getByText(message)).toBeVisible();
        expect(api.callsTo('POST', INVITES_PATH)).toHaveLength(1);

        // The success heading is what starts the 2s close and refetch, so
        // its absence means neither is coming.
        await expect(
          dialog.getByRole('heading', { name: 'Invitation sent!' })
        ).toHaveCount(0);
        await expect(dialog.getByLabel('Email address')).toHaveValue(
          NEW_INVITEE
        );
        await expect(
          dialog.getByRole('button', { name: 'Send invitation' })
        ).toBeEnabled();
        expect(api.callsTo('GET', TEAM_PATH)).toHaveLength(loadsBefore);
        await expect(pendingInvitesCard(page)).not.toContainText(NEW_INVITEE);
      });
    }

    test('an owner changes a contributor to observer', async ({ page, api }) => {
      const rolePath = `${memberPath(CONTRIBUTOR_MEMBER.user.uid)}/role`;
      api.patch(rolePath, ok(null));
      const loadsBefore = api.callsTo('GET', TEAM_PATH).length;

      await openMember(page, CONTRIBUTOR_MEMBER.user.email);
      const dialog = userDialog(page);
      // The role select has no label; it is the only combobox in the modal.
      await dialog.getByRole('combobox').click();
      await page.getByRole('option', { name: /^Observer/ }).click();
      await expect(
        dialog.getByText('Role will change from Contributor to observer')
      ).toBeVisible();
      await dialog.getByRole('button', { name: 'Save changes' }).click();

      // Both a toast and a line in the modal say this; check the modal's.
      await expect(dialog.getByText('Role updated successfully')).toBeVisible();
      const roleChanges = api.callsTo('PATCH', rolePath);
      expect(roleChanges).toHaveLength(1);
      expect(roleChanges[0].body).toEqual({ role: 'observer' });

      // The page refetches the team 2s after the save.
      await expect
        .poll(() => api.callsTo('GET', TEAM_PATH).length)
        .toBeGreaterThan(loadsBefore);
    });

    // One test per role the select offers, so each option is picked once
    // (contributor to observer is the test above). Picking the role a member
    // already has is left out: it still sends a PATCH, a bug with no issue
    // number yet.
    const roleChanges = [
      { from: 'contributor', to: 'admin', option: /^Admin/, shown: 'Admin' },
      {
        from: 'admin',
        to: 'contributor',
        option: /^Contributor/,
        shown: 'Contributor',
      },
      {
        from: 'observer',
        to: 'contributor',
        option: /^Contributor/,
        shown: 'Contributor',
      },
    ] as const;

    for (const { from, to, option, shown } of roleChanges) {
      test(`an owner changes a ${from} to ${to} and the table shows it`, async ({
        page,
        api,
      }) => {
        const member = memberRecord({
          uid: `usr_e2e_${from}`,
          name: `E2E ${from} member`,
          email: `${from}.member@example.com`,
          role: from,
        });
        const rolePath = `${memberPath(member.user.uid)}/role`;
        // Lists the new role once the PATCH is in.
        api
          .patch(rolePath, ok(null))
          .get(TEAM_PATH, () =>
            teamReply({
              members: [
                OWNER_MEMBER,
                api.callsTo('PATCH', rolePath).length
                  ? { ...member, role: to }
                  : member,
              ],
            })
          );
        await page.reload();
        const loadsBefore = api.callsTo('GET', TEAM_PATH).length;

        await openMember(page, member.user.email);
        await pickRole(page, option);
        await userDialog(page)
          .getByRole('button', { name: 'Save changes' })
          .click();

        await expect(
          userDialog(page).getByText('Role updated successfully')
        ).toBeVisible();
        const patches = api.callsTo('PATCH', rolePath);
        expect(patches).toHaveLength(1);
        expect(patches[0].body).toEqual({ role: to });

        await expect
          .poll(() => api.callsTo('GET', TEAM_PATH).length)
          .toBeGreaterThan(loadsBefore);
        // The open dialog hides the table from the accessibility tree.
        await closeUserDialog(page);
        await expect(memberRow(page, member.user.email)).toContainText(shown);
      });
    }

    // A failed save toasts the server's message, keeps the pending change
    // and "Save changes", and does not refetch (UserDetailsModal.tsx,
    // handleSave).
    for (const status of [400, 500]) {
      test(`a ${status} on "Save changes" shows the error and keeps the old role`, async ({
        page,
        api,
      }) => {
        const rolePath = `${memberPath(CONTRIBUTOR_MEMBER.user.uid)}/role`;
        const message = `E2E role change failed with ${status}`;
        api.patch(rolePath, fail(status, message));
        const loadsBefore = api.callsTo('GET', TEAM_PATH).length;

        await openMember(page, CONTRIBUTOR_MEMBER.user.email);
        await pickRole(page, /^Observer/);
        const dialog = userDialog(page);
        await dialog.getByRole('button', { name: 'Save changes' }).click();

        await expect(
          page.getByText(`Failed to update user: ${message}`)
        ).toBeVisible();
        expect(api.callsTo('PATCH', rolePath)).toHaveLength(1);
        await expect(dialog.getByText('Role updated successfully')).toHaveCount(
          0
        );
        await expect(
          dialog.getByText('Role will change from Contributor to observer')
        ).toBeVisible();
        await expect(
          dialog.getByRole('button', { name: 'Save changes' })
        ).toBeEnabled();
        expect(api.callsTo('GET', TEAM_PATH)).toHaveLength(loadsBefore);

        await closeUserDialog(page);
        await expect(
          memberRow(page, CONTRIBUTOR_MEMBER.user.email)
        ).toContainText('Contributor');
      });
    }

    test('an owner removes a member after confirming', async ({ page, api }) => {
      const removePath = memberPath(CONTRIBUTOR_MEMBER.user.uid);
      // Once the DELETE is in, the refetch no longer lists the member.
      api
        .delete(removePath, ok(null))
        .get(TEAM_PATH, () =>
          teamReply({
            members: api.callsTo('DELETE', removePath).length
              ? [OWNER_MEMBER]
              : [OWNER_MEMBER, CONTRIBUTOR_MEMBER],
          })
        );
      const loadsBefore = api.callsTo('GET', TEAM_PATH).length;

      await openMember(page, CONTRIBUTOR_MEMBER.user.email);
      await userDialog(page).getByRole('button', { name: 'Remove user' }).click();

      const confirm = removeDialog(page);
      await expect(confirm).toContainText(
        `Are you sure you want to remove ${CONTRIBUTOR_MEMBER.user.name} from this project?`
      );
      // Nothing is sent until the user confirms.
      expect(api.callsTo('DELETE', removePath)).toHaveLength(0);
      await confirm.getByRole('button', { name: 'Remove', exact: true }).click();

      await expect(
        page.getByText('Member removed from the project successfully')
      ).toBeVisible();
      expect(api.callsTo('DELETE', removePath)).toHaveLength(1);
      await expect
        .poll(() => api.callsTo('GET', TEAM_PATH).length)
        .toBeGreaterThan(loadsBefore);
      await expect(userDialog(page)).toBeHidden();
      await expect(memberRow(page, CONTRIBUTOR_MEMBER.user.email)).toHaveCount(0);
      await expect(memberRow(page, OWNER_MEMBER.user.email)).toBeVisible();
    });

    test('"Cancel" in the remove dialog closes it and sends nothing', async ({
      page,
      api,
    }) => {
      const removePath = memberPath(CONTRIBUTOR_MEMBER.user.uid);
      api.delete(removePath, ok(null));

      await openMember(page, CONTRIBUTOR_MEMBER.user.email);
      await userDialog(page).getByRole('button', { name: 'Remove user' }).click();
      const confirm = removeDialog(page);
      await confirm.getByRole('button', { name: 'Cancel' }).click();

      await expect(confirm).toBeHidden();
      await expect(userDialog(page)).toBeVisible();
      expect(api.callsTo('DELETE', removePath)).toHaveLength(0);
    });

    // A failed remove toasts the server's message and leaves both dialogs
    // open: only success closes the confirm dialog and starts the 2s close
    // and refetch (UserDetailsModal.tsx, handleRemoveUser).
    for (const status of [400, 500]) {
      test(`a ${status} on "Remove" shows the error and keeps the member`, async ({
        page,
        api,
      }) => {
        const removePath = memberPath(CONTRIBUTOR_MEMBER.user.uid);
        const message = `E2E remove failed with ${status}`;
        api.delete(removePath, fail(status, message));
        const loadsBefore = api.callsTo('GET', TEAM_PATH).length;

        await openMember(page, CONTRIBUTOR_MEMBER.user.email);
        await userDialog(page)
          .getByRole('button', { name: 'Remove user' })
          .click();
        const confirm = removeDialog(page);
        await confirm.getByRole('button', { name: 'Remove', exact: true }).click();

        await expect(page.getByText(message)).toBeVisible();
        expect(api.callsTo('DELETE', removePath)).toHaveLength(1);
        await expect(
          page.getByText('Member removed from the project successfully')
        ).toHaveCount(0);
        // Still open, and "Remove" can be pressed again.
        await expect(
          confirm.getByRole('button', { name: 'Remove', exact: true })
        ).toBeEnabled();
        expect(api.callsTo('GET', TEAM_PATH)).toHaveLength(loadsBefore);

        // The open dialogs hide the table from the accessibility tree, so
        // close both before reading the row.
        await confirm.getByRole('button', { name: 'Cancel' }).click();
        await expect(userDialog(page)).toBeVisible();
        await userDialog(page).getByRole('button', { name: 'Close' }).click();
        await expect(userDialog(page)).toBeHidden();
        await expect(
          memberRow(page, CONTRIBUTOR_MEMBER.user.email)
        ).toBeVisible();
      });
    }

    test('the owner row has no role select and no remove button', async ({
      page,
    }) => {
      await openMember(page, OWNER_MEMBER.user.email);
      const dialog = userDialog(page);

      await expect(dialog.getByText('Account information')).toBeVisible();
      await expect(dialog.getByRole('combobox')).toHaveCount(0);
      await expect(
        dialog.getByRole('button', { name: 'Remove user' })
      ).toHaveCount(0);
    });
  });

  test.describe('answering an email invite', () => {
    test.beforeEach(({ api }) => {
      mockSession(api);
      mockOverview(api);
    });

    test('accepting reloads onto the overview with projects loaded', async ({
      page,
      api,
    }) => {
      mockInviteStatus(api);
      api.post(ACCEPT_PATH, ok(null));

      await page.goto(INVITE_PAGE);
      await expect(
        page.getByRole('heading', { name: PENDING_INVITE.project.name })
      ).toBeVisible();
      // With an invite in the URL the bootstrap stops after users/me.
      expect(api.callsTo('GET', 'projects')).toHaveLength(0);

      await acceptButton(page).click();

      await expect(
        page.getByText('Project invite accepted successfully.', { exact: false })
      ).toBeVisible();
      const accepts = api.callsTo('POST', ACCEPT_PATH);
      expect(accepts).toHaveLength(1);
      expect(accepts[0].body).toEqual({ token: INVITE_TOKEN });

      // After 2s a full reload drops the parameter, and `/` sends the user on
      // to their project.
      await expect(page).toHaveURL(OVERVIEW_PAGE);
      expect(api.callsTo('GET', 'projects')).not.toHaveLength(0);
      await expect(inviteHeading(page)).toBeHidden();
    });

    test('an expired invite says so and offers only "Close"', async ({
      page,
      api,
    }) => {
      mockInviteStatus(api, { invite: EXPIRED_INVITE });

      await page.goto(INVITE_PAGE);

      await expect(
        page.getByText(
          'This invitation has expired and can no longer be accepted.'
        )
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Close', exact: true })
      ).toBeVisible();
      await expect(acceptButton(page)).toHaveCount(0);
      await expect(declineButton(page)).toHaveCount(0);
    });

    test('declining sends the token and reloads without the invite', async ({
      page,
      api,
    }) => {
      mockInviteStatus(api);
      api.post(DECLINE_PATH, ok(null));

      await page.goto(INVITE_PAGE);
      await declineButton(page).click();

      await expect(
        page.getByText('Project invite declined successfully')
      ).toBeVisible();
      const declines = api.callsTo('POST', DECLINE_PATH);
      expect(declines).toHaveLength(1);
      expect(declines[0].body).toEqual({ token: INVITE_TOKEN });

      await expect(page).toHaveURL(OVERVIEW_PAGE);
      await expect(inviteHeading(page)).toBeHidden();
      expect(api.callsTo('POST', ACCEPT_PATH)).toHaveLength(0);
    });
    test('an invite already accepted says so and offers only "Close"', async ({
      page,
      api,
    }) => {
      mockInviteStatus(api, { invite: ACCEPTED_INVITE });

      await page.goto(INVITE_PAGE);

      await expect(page.getByText('Status: Accepted')).toBeVisible();
      await expect(
        page.getByText('You have successfully joined this project!')
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Close', exact: true })
      ).toBeVisible();
      await expect(acceptButton(page)).toHaveCount(0);
      await expect(declineButton(page)).toHaveCount(0);
    });

    // An invite the server cannot find (bad or removed token) fails the status
    // call. The modal toasts the error and reloads `/` without the parameter.
    // Known gap, no issue yet: on the way out `handleClose` also toasts
    // "Project invite declined successfully". The reload is immediate, so
    // neither toast can be read reliably and neither is checked here.
    test('an invite the server cannot find reloads onto the overview', async ({
      page,
      api,
    }) => {
      api.get(
        INVITE_STATUS_PATH,
        fail(
          404,
          "We couldn't find this invitation. The link may be invalid or the invitation may have been removed."
        )
      );

      await page.goto(INVITE_PAGE);

      await expect(page).toHaveURL(OVERVIEW_PAGE);
      await expect(inviteHeading(page)).toBeHidden();
      expect(api.callsTo('GET', 'projects')).not.toHaveLength(0);
      expect(api.callsTo('POST', ACCEPT_PATH)).toHaveLength(0);
      expect(api.callsTo('POST', DECLINE_PATH)).toHaveLength(0);
    });

    // What the server answers to an accept it refuses (acceptProjectInvite in
    // projects.service.ts): a token it cannot find, an invite already used,
    // declined or cancelled (so also one accepted or revoked since the modal
    // opened), plus a plain server fault and a dropped connection.
    const acceptFailures: { name: string; reply: MockReply; message: string }[] =
      [
        {
          name: 'a 404 (unknown token)',
          reply: fail(
            404,
            "We couldn't find this invitation. The link may be invalid or the invitation may have been removed."
          ),
          message: "We couldn't find this invitation.",
        },
        {
          name: 'a 409 (already used or cancelled)',
          reply: fail(
            409,
            'This invitation is no longer available. It may have already been used, declined, or cancelled.'
          ),
          message: 'This invitation is no longer available.',
        },
        {
          name: 'a 500',
          reply: fail(500, 'E2E server fault'),
          message: 'E2E server fault',
        },
        {
          name: 'a network failure',
          reply: networkError(),
          message: 'Network error - please check your connection',
        },
      ];

    for (const { name, reply, message } of acceptFailures) {
      test(`${name} on "Accept Invitation" shows the error and stays put`, async ({
        page,
        api,
      }) => {
        mockInviteStatus(api);
        api.post(ACCEPT_PATH, reply);

        await page.goto(INVITE_PAGE);
        await acceptButton(page).click();

        await expect(page.getByText(message, { exact: false })).toBeVisible();
        expect(api.callsTo('POST', ACCEPT_PATH)).toHaveLength(1);
        // Only success starts the 2s reload. The buttons coming back means
        // the failure path ran and no reload is on its way.
        await expect(acceptButton(page)).toBeVisible();
        await expect(declineButton(page)).toBeVisible();
        await expect(
          page.getByText('Project invite accepted successfully.', {
            exact: false,
          })
        ).toHaveCount(0);
        await expect(page).toHaveURL(INVITE_PAGE);
        expect(api.callsTo('GET', 'projects')).toHaveLength(0);
      });
    }

    for (const status of [400, 500]) {
      test(`a ${status} on "Decline" shows the error and brings the buttons back`, async ({
        page,
        api,
      }) => {
        const message = `E2E decline failed with ${status}`;
        mockInviteStatus(api);
        api.post(DECLINE_PATH, fail(status, message));

        await page.goto(INVITE_PAGE);
        await declineButton(page).click();

        await expect(page.getByText(message)).toBeVisible();
        expect(api.callsTo('POST', DECLINE_PATH)).toHaveLength(1);
        await expect(
          page.getByText('Project invite declined successfully')
        ).toHaveCount(0);
        await expect(page).toHaveURL(INVITE_PAGE);
        expect(api.callsTo('POST', ACCEPT_PATH)).toHaveLength(0);

        // handleDecline never calls setLoading(false) on a non-200, so the
        // modal stays a spinner with no buttons. Remove this line when it is
        // fixed.
        test.fail(true, '#1186: a failed Decline leaves the spinner on forever');
        await expect(declineButton(page)).toBeVisible();
        await expect(acceptButton(page)).toBeVisible();
      });
    }
  });
});
