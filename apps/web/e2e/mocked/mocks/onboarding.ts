import type { ProjectWithUserRoleI } from '@shared-core/types/interface.app'
import type { ApiMock } from '../api-mock'
import type { DomainJoinMatch } from '@/lib/domainJoin'

import { ok } from '../helpers/envelope'
import { mockOverview } from './overview'
import { MAIN_PROJECT, USER, WORKSPACE } from './session'

// Made up on purpose. Never paste real API responses here: the repo is public.

export const ONBOARDING_PATH = 'users/onboarding'
export const DOMAIN_MATCH_PATH = 'domain-join/match'
export const DOMAIN_JOIN_PATH = 'domain-join/join'
export const CREATE_PROJECT_PATH = 'projects'

// A user who has never onboarded: the bootstrap sends them to /onboard.
export const NEW_USER = {
  ...USER,
  primaryWorkspaceUid: null,
  primaryProjectUid: null,
}

// The project `POST users/onboarding` creates. The server makes it the user's
// main project, so the next `users/me` points at it.
export const ONBOARDED_PROJECT: ProjectWithUserRoleI = {
  ...MAIN_PROJECT,
  uid: 'p_e2e_onboarded',
  slug: 'e2e-onboarded-project',
  name: 'E2E Onboarded Project',
}

// The project `POST projects` creates on /create-project.
export const CREATED_PROJECT: ProjectWithUserRoleI = {
  ...MAIN_PROJECT,
  uid: 'p_e2e_created',
  slug: 'e2e-created-project',
  name: 'E2E Created Project',
  createdAt: new Date('2026-03-01T00:00:00Z'),
  updatedAt: new Date('2026-03-01T00:00:00Z'),
}

// One workspace per plan, so `/create-project?type=...` can be checked
// against the `workspaceUid` it sends. `WORKSPACE` is the private one.
export const PLATFORM_WORKSPACE = {
  ...WORKSPACE,
  uid: 'ws_e2e_platform',
  name: 'E2E Platform Workspace',
  slug: 'e2e-platform-workspace',
  type: 'platform',
}

export const DEV_WORKSPACE = {
  ...WORKSPACE,
  uid: 'ws_e2e_dev',
  name: 'E2E Dev Workspace',
  slug: 'e2e-dev-workspace',
  type: 'development',
}

// A project the user's email domain may join (`GET domain-join/match`).
export const DOMAIN_PROJECT: ProjectWithUserRoleI = {
  ...MAIN_PROJECT,
  uid: 'p_e2e_domain',
  slug: 'e2e-domain-project',
  name: 'E2E Domain Project',
  userRole: 'contributor',
}

export const DOMAIN_MATCH: DomainJoinMatch = {
  projectUid: DOMAIN_PROJECT.uid,
  projectName: DOMAIN_PROJECT.name,
  projectImage: null,
  projectDescription: 'A made-up project for E2E tests.',
  workspaceUid: WORKSPACE.uid,
  workspaceName: WORKSPACE.name,
  domain: 'e2e.example',
  memberCount: 4,
}

// The join route builds its own envelope (join-domain.service.ts), with its
// own code and message.
export const DOMAIN_JOINED = {
  ...ok({
    projectUid: DOMAIN_PROJECT.uid,
    projectName: DOMAIN_PROJECT.name,
    workspaceUid: WORKSPACE.uid,
    projectRole: 'contributor',
  }),
  message: `You have joined ${DOMAIN_PROJECT.name}`,
  code: 'domain_join_accepted',
}

interface NewUserOptions {
  /** What `GET domain-join/match` offers. Default: nothing. */
  match?: DomainJoinMatch | null
}

// A user with no workspace yet, through to the overview they land on.
// `users/me` and `projects` answer as a new user until onboarding or a domain
// join has been sent, then as a user whose main project is the one made or
// joined. Onboarding answers `ok({})` here; a test overrides it to fail.
export function mockNewUserSession(
  api: ApiMock,
  { match = null }: NewUserOptions = {},
) {
  const project = () => {
    if (api.callsTo('POST', ONBOARDING_PATH).length) return ONBOARDED_PROJECT
    if (api.callsTo('POST', DOMAIN_JOIN_PATH).length) return DOMAIN_PROJECT
    return null
  }

  api
    .get('users/me', () => {
      const joined = project()
      return ok(
        joined
          ? {
              ...USER,
              primaryWorkspaceUid: WORKSPACE.uid,
              primaryProjectUid: joined.uid,
            }
          : NEW_USER,
      )
    })
    .get('projects', () => {
      const joined = project()
      return ok({
        projects: joined ? [joined] : [],
        workspaces: [WORKSPACE],
      })
    })
    .get('workspace/my', ok([]))
    .get('notifications', ok({ notifications: [] }))
    .get(DOMAIN_MATCH_PATH, ok({ match }))
    .post(ONBOARDING_PATH, ok({}))
    .post(DOMAIN_JOIN_PATH, DOMAIN_JOINED)

  mockOverview(api)
}

// An onboarded user adding a project: the main project in the private
// workspace, plus a platform and a development workspace. `POST projects`
// returns `CREATED_PROJECT`, and `projects` lists it once it was sent, so the
// overview it lands on can find it.
export function mockAddProject(api: ApiMock) {
  api
    .get('users/me', ok(USER))
    .get('projects', () =>
      ok({
        projects: api.callsTo('POST', CREATE_PROJECT_PATH).length
          ? [CREATED_PROJECT, MAIN_PROJECT]
          : [MAIN_PROJECT],
        workspaces: [WORKSPACE, PLATFORM_WORKSPACE, DEV_WORKSPACE],
      }),
    )
    .get('workspace/my', ok([]))
    .get('notifications', ok({ notifications: [] }))
    .get(DOMAIN_MATCH_PATH, ok({ match: null }))
    .post(CREATE_PROJECT_PATH, ok(CREATED_PROJECT))

  mockOverview(api)
}
