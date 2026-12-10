import { ok } from '../helpers/envelope';
import type { ApiMock } from '../api-mock';
import { MAIN_PROJECT, USER } from './session';

// Made up on purpose. Never paste real API responses here: the repo is public.

type ProjectRole = 'owner' | 'admin' | 'contributor' | 'observer';

interface MemberOptions {
  uid: string;
  name: string;
  email: string;
  role: ProjectRole;
}

// One entry of `data.members` from `GET projects/<uid>/allmembers`
// (`getProjectMembersAndInvitations` in projects.service.ts). The member's
// `user.uid` is the id the role PATCH and the DELETE send.
export function memberRow({ uid, name, email, role }: MemberOptions) {
  return {
    role,
    joinedAt: '2026-03-01T00:00:00Z',
    invitedAt: '2026-02-28T00:00:00Z',
    lastActiveAt: null,
    extraPermissions: [],
    siteAccess: 'all_sites',
    restrictedSites: [],
    user: {
      uid,
      name,
      email,
      // Set, so the page draws an <img> and not the generated avatar.
      image: 'e2e-avatar.png',
      isActive: true,
    },
  };
}

/** The logged-in user, who owns the main project. */
export const OWNER_MEMBER = memberRow({
  uid: USER.uid,
  name: 'Ada Tester',
  email: USER.email,
  role: 'owner',
});

export const CONTRIBUTOR_MEMBER = memberRow({
  uid: 'usr_e2e_contributor',
  name: 'E2E Field Worker',
  email: 'field.worker@example.com',
  role: 'contributor',
});

export const TEAM_MEMBERS = [OWNER_MEMBER, CONTRIBUTOR_MEMBER];

// One entry of `data.invitations`. The server lists pending invites only.
export function invitationRow({
  email,
  role,
}: {
  email: string;
  role: Exclude<ProjectRole, 'owner'>;
}) {
  return {
    uid: `inv_e2e_${email.split('@')[0].replace(/\W/g, '_')}`,
    email,
    role,
    status: 'pending',
    message: null,
    expiresAt: '2099-01-01T00:00:00Z',
    acceptedAt: null,
    createdAt: '2026-03-02T00:00:00Z',
    token: `tok_e2e_${email.split('@')[0].replace(/\W/g, '_')}`,
    invitedBy: { uid: USER.uid, email: USER.email, name: 'Ada Tester' },
  };
}

export const TEAM_PATH = `projects/${MAIN_PROJECT.uid}/allmembers`;

/** The `GET projects/<uid>/allmembers` reply. */
export function teamReply({
  members = TEAM_MEMBERS,
  invitations = [] as ReturnType<typeof invitationRow>[],
} = {}) {
  return ok({ members, invitations });
}

// Everything the Team page loads for the main project: members and invites,
// the leaderboard (for tree counts per member) and the activity feed. The
// activity body is `{ data, total, page, limit }` inside the envelope, which
// the page reads as `data.data`.
export function mockTeamPage(api: ApiMock) {
  api
    .get(TEAM_PATH, teamReply())
    .get(
      `analytics/${MAIN_PROJECT.uid}/leaderboard`,
      ok({
        items: [{ uid: CONTRIBUTOR_MEMBER.user.uid, totalTrees: 42 }],
        totalCount: 1,
        currentPage: 1,
        pageSize: 1000,
        totalPages: 1,
      })
    )
    .get(
      `projects/${MAIN_PROJECT.uid}/team-activity`,
      ok({ data: [], total: 0, page: 1, limit: 20 })
    );
}
