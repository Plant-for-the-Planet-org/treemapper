# E2E user flows plan (Playwright)

Which user flows to cover next in the web dashboard (`apps/web`), in what
order, and what each one needs. It builds on
[e2e-testing-plan.md](./e2e-testing-plan.md), which holds the strategy, the
test layers, the harness and the CI setup. Read that first.

**Status:** proposed 2026-11-04, for review. Written so far: F1 scenario 1 in
Layer 2 (full stack, local only, 2026-11-05), F2 in Layer 1 except the switch
across workspaces (`mocked/specs/project-links.spec.ts`, 2026-11-11), F2 scenario 1 in
Layer 2 (`fullstack/specs/project-links.spec.ts`, 2026-11-12), F3 in Layer 1
(`mocked/specs/session-errors.spec.ts`, 2026-11-25), F4 in Layer 1
(`mocked/specs/new-intervention.spec.ts`, 2026-12-03), F6 in Layer 1
(`mocked/specs/sites.spec.ts`), F5 in Layer 1
(`mocked/specs/interventions.spec.ts`, 2026-12-07), and F8 in Layer 1
except invite links and its bugs (`mocked/specs/team.spec.ts`, 2026-12-09),
F12 in Layer 1, with its open questions as `test.fixme`
(`mocked/specs/roles/`, 2026-12-14), F11 in Layer 1
(`mocked/specs/project-settings.spec.ts`, 2026-12-16), F7 in Layer 1
(`mocked/specs/bulk-upload.spec.ts`, 2026-12-18), and F10 in Layer 1
(`mocked/specs/onboarding.spec.ts`, 2026-12-22).

**How this was made:** by reading the code, not by running the app. Labels,
endpoints and bugs below come from the source and give a path where it
matters. Treat a label as a starting point for a locator, and check it in the
browser (`--ui` or `--debug`) when you write the test.

**Why these flows:** each one covers something users rely on, and each one
walks through a different part of the code. Writing them in order is also a
guided tour of the app: the bootstrap and stores first, then the field data
that is the core of TreeMapper, then teams and review, then admin.

---

## Contents

- [What is already covered](#what-is-already-covered)
- [Facts every flow depends on](#facts-every-flow-depends-on)
- [Priority and order](#priority-and-order)
- [Shared prerequisites](#shared-prerequisites)
- Flows
  - [F1. A returning user lands on their project](#f1-a-returning-user-lands-on-their-project)
  - [F2. Deep links, unknown projects and the project switcher](#f2-deep-links-unknown-projects-and-the-project-switcher)
  - [F3. Session error screens](#f3-session-error-screens)
  - [F4. Record a single-tree intervention](#f4-record-a-single-tree-intervention)
  - [F5. Find and manage interventions](#f5-find-and-manage-interventions)
  - [F6. Create and edit a site from a file](#f6-create-and-edit-a-site-from-a-file)
  - [F7. Bulk upload interventions from a CSV](#f7-bulk-upload-interventions-from-a-csv)
  - [F8. Grow the team: invite, accept, change role](#f8-grow-the-team-invite-accept-change-role)
  - [F9. Review a submission on the approval board](#f9-review-a-submission-on-the-approval-board)
  - [F10. A new user onboards and creates a project](#f10-a-new-user-onboards-and-creates-a-project)
  - [F11. Project settings and the API key](#f11-project-settings-and-the-api-key)
  - [F12. What each role can see and do](#f12-what-each-role-can-see-and-do)
- [Later, and not E2E](#later-and-not-e2e)
- [Bugs these flows are expected to surface](#bugs-these-flows-are-expected-to-surface)
- [Questions to settle before some flows](#questions-to-settle-before-some-flows)

---

## What is already covered

`apps/web/e2e/mocked/specs/auth.spec.ts` covers login and logout in full: the
redirect to login, the PKCE round trip, silent login, stale tokens, callback
errors, open redirects, logout (also from the collapsed sidebar), and logout
while impersonating. None of the flows below repeat that. They all start
logged in (`test.use({ loggedIn: true })`).

`apps/web/e2e/fullstack/specs/landing.spec.ts` covers F1 scenario 1 in Layer 2,
and `fullstack/specs/project-links.spec.ts` covers F2 scenario 1: a real Auth0 login
(reused while the saved token is good), a local server and a local database.
They run only when asked (`E2E_FULLSTACK=1`), never in CI. How to run it is in
[e2e-testing-plan.md, "Running locally and in
CI"](./e2e-testing-plan.md#running-locally-and-in-ci).

`apps/web/e2e/mocked/specs/project-links.spec.ts` covers F2 in Layer 1: deep links, an
unknown project, the switcher within one workspace, legacy `/dashboard` links
and an invite on a project route. See [F2](#f2-deep-links-unknown-projects-and-the-project-switcher)
for what is in and what is left out.

`apps/web/e2e/mocked/specs/session-errors.spec.ts` covers F3 in Layer 1: the
error screens for 401 and 403, the retry loop for every other failure (timed
with `page.clock`), getting back to the dashboard, and every button on the
error screens. See [F3](#f3-session-error-screens) for the full list.

`apps/web/e2e/mocked/specs/new-intervention.spec.ts` covers F4 in Layer 1:
recording a single tree from the list's top bar, validation, a failed save and
"Try Again", the observer gate, planning mode, an unknown species, and a multi
tree polygon from a GeoJSON file. See [F4](#f4-record-a-single-tree-intervention).

`apps/web/e2e/mocked/specs/interventions.spec.ts` covers F5 in Layer 1: the
list's filters, HID search and date preset, deep links, the detail, inline
description and species count edits, delete, the contributor gate, bulk start
date and bulk site, page 2 and the empty state. See
[F5](#f5-find-and-manage-interventions).

`apps/web/e2e/mocked/specs/sites.spec.ts` covers F6 in Layer 1: creating a
site from a GeoJSON or KML file, refused and broken files, a failed create,
editing the name or the geometry, granting site access, the list's search,
filter and sort, and the contributor gate. See
[F6](#f6-create-and-edit-a-site-from-a-file).

`apps/web/e2e/mocked/specs/team.spec.ts` covers F8 in Layer 1: inviting by
email, a bad email, the invite role list, changing a role, removing a member,
the owner row, and accepting, declining or opening an expired email invite
from `/`. See [F8](#f8-grow-the-team-invite-accept-change-role).

`apps/web/e2e/mocked/specs/project-settings.spec.ts` covers F11 in Layer 1: saving
general settings, a failed save, adding an image, the location from a file,
the approval board, the API key life cycle, and deleting the project. See
[F11](#f11-project-settings-and-the-api-key).

`apps/web/e2e/mocked/specs/onboarding.spec.ts` covers F10 in Layer 1: a new
user onboarding with each plan, the survey, a failed onboarding, joining a
project by email domain, and an existing user adding a project from the
switcher. See [F10](#f10-a-new-user-onboards-and-creates-a-project).

`apps/web/e2e/mocked/specs/roles/` covers F12 in Layer 1: the sidebar
and top bar per role, the gated URLs, what a contributor gets when Settings,
Approvals or Team is refused, and species and forms for an observer. The open
questions and one known bug are `test.fixme`. See
[F12](#f12-what-each-role-can-see-and-do).

Tests 2 to 5 in [e2e-testing-plan.md, "First five
tests"](./e2e-testing-plan.md#first-five-tests) map to F1, F2, the legacy
links part of F2, and F10 here. Tests 3, 4 (F2) and 5 (F10) are written.
Test 2 (F1) has only its Layer 2 version so far. Their step
lists live in that file and are not copied here; this file adds what they
need and where they sit in the order.

---

## Facts every flow depends on

These shape how every test is mocked. All were read in the code.

- **The fetcher never throws on an HTTP error.**
  `packages/shared-core/fetchApi/customFetch.ts` returns
  `{ statusCode, message, code, data: null }` for any non-2xx, and a network
  failure gives `statusCode: 0`. Pages check `body.statusCode`. A `try/catch`
  around a fetcher never sees an HTTP error, which is the cause of several
  "shows success on failure" bugs below.
- **Every success body says `statusCode: 200`**, even for a `POST` that answers
  201 on the wire (`apps/server/src/common/interceptors/response.interceptor.ts`).
  Use `ok(data)` from `e2e/mocked/helpers/envelope.ts` for every success mock.
- **Some fetchers wrap one level deeper.** The presign call is read as
  `data.data.uploadUrl` on the profile page, and the approval queues as
  `data.data[]`. Copy the shape the page reads, not what looks tidy.
- **Stores live in memory only.** Every full page load runs the bootstrap again
  (`GET /users/me`, `GET /projects`, `GET /workspace/my`, `GET /notifications`),
  so every test needs `mockSession(api)`. Flows that end in
  `window.location.href = ...` reload and bootstrap again.
- **Gates are client side and role based.** `selectedProject.userRole` drives
  almost every gate. Helpers are in `apps/web/src/lib/projectAccess.ts`
  (`isProjectAdmin`, `canWriteToProject`), but many pages compare strings by
  hand. The extra permissions (`approve_intervention`, `add_site`, and the rest)
  are set on the Team page and **never checked anywhere in the web app**,
  though the server honours them (see [F12](#f12-what-each-role-can-see-and-do)).
- **Image uploads leave `/api/server`.** The browser calls
  `POST /api/server/users/presign-url`, then `PUT /api/upload-image?uploadUrl=...`
  on the app's own origin. That second route is a Next route handler, so the
  API mock does not catch it and `blockedHosts` does not block it: unmocked, the
  Next server would fetch `uploadUrl` itself. Every flow that uploads an image
  must route it (see [Shared prerequisites](#shared-prerequisites)).
- **Maps cannot be read.** Every flow below can be finished without a map
  click: typed coordinates, a geometry file, or a CSV.

---

## Priority and order

Score: **Value** is how much users lose if it breaks. **Learn** is how much
new code the test walks through. **Effort** is the mock and fixture work.

| # | Flow | Value | Learn | Effort | Phase |
|---|---|---|---|---|---|
| F1 | Returning user lands on their project | High | High (bootstrap, stores, overview) | Low | A |
| F2 | Deep links, unknown project, project switcher, legacy links | High | Medium (routing) | Low | A |
| F3 | Session error screens | Medium | Medium (error states, `page.clock`) | Low | A |
| F4 | Record a single-tree intervention | **Highest** | High (core form, payloads, uploads) | Medium | B |
| F5 | Find and manage interventions | High | High (filters, query params, edits) | Medium | B |
| F6 | Create and edit a site from a file | High | Medium (geometry, site access) | Medium | B |
| F7 | Bulk upload from a CSV | Medium-High | Medium (parsing, validation, stepper) | Medium | B |
| F8 | Invite, accept, change role | High | Medium (invites, reload flows) | Medium | C |
| F9 | Review on the approval board | Medium-High | Medium (board, threads) | Medium | C |
| F10 | New user onboards | High | Medium (standalone pages) | Medium | C |
| F11 | Project settings and API key | Medium | Medium (tabs, save payload) | Low-Med | D |
| F12 | What each role can see and do | Medium | Low (gates only) | Low per role | D |

**Why this order:**

1. **Phase A** builds the fixtures every later test reuses (a project with
   sites, roles, a second project) and is the cheapest way to learn how a page
   load works. Do it first even though F4 is the most valuable flow.
2. **Phase B** is what TreeMapper exists for: recording interventions and the
   sites they sit in. F4 comes before F5 so that the list test can reuse the
   intervention data builder.
3. **Phase C** is about people: teams, invites and review. These flows reload
   the page on purpose, so they need the patterns from Phase A.
4. **Phase D** is breadth. F12 grows one role at a time and waits on the
   intended role rules (see [Questions](#questions-to-settle-before-some-flows)).

Suggested spec files, one per area, in `apps/web/e2e/mocked/specs/`:
`landing.spec.ts` (F1), `project-links.spec.ts` (F2), `session-errors.spec.ts` (F3),
`new-intervention.spec.ts` (F4), `interventions.spec.ts` (F5),
`sites.spec.ts` (F6), `bulk-upload.spec.ts` (F7), `team.spec.ts` (F8),
`approvals.spec.ts` (F9), `onboarding.spec.ts` (F10), `project-settings.spec.ts` (F11),
`roles/` (F12).

---

## Shared prerequisites

Build these once, in the order the flows need them.

| Need | Where | First used by |
|---|---|---|
| A second project (**done**: `SECOND_PROJECT`, same workspace, passed as `mockSession(api, { projects })`), and the project with each role (**done**, no helper: `{ ...MAIN_PROJECT, userRole }`, wrapped by `signInAs` in `roles/roles.shared.ts`) | `e2e/mocked/mocks/session.ts` | F1, F2, F12 |
| A second workspace with a project in it (not yet; only the cross-workspace switch needs it) | `e2e/mocked/mocks/session.ts` | F2 scenario 3 |
| Overview mocks: KPIs, recent additions, map data (**done**: `mockOverview(api)`, any project uid) | `e2e/mocked/mocks/overview.ts` | F1, F2 |
| A pending, an expired and an accepted invite and their status mock (**done**: `PENDING_INVITE`, `EXPIRED_INVITE`, `ACCEPTED_INVITE`, `mockInviteStatus(api)`) | `e2e/mocked/mocks/invites.ts` | F2, F8 |
| Typed builders for sites, interventions, species and members, made up and small (sites and species **done**: `SITES`, `SPECIES`, `mockNewInterventionPage`, and an empty `mockInterventionList`; full site rows, site members and the sites page **done**: `PROJECT_SITES`, `SITE_OWNER`, `SITE_CONTRIBUTOR`, `siteMembersReply`, `mockSitesPage`, `square()`; interventions **done**: `interventionRow()`, `INTERVENTIONS`, `interventionListReply()`, `mockInterventionsPage()`; project members **done**: `memberRow()`, `OWNER_MEMBER`, `CONTRIBUTOR_MEMBER`, `invitationRow()`, `teamReply()`, `mockTeamPage()`; the species page **done**: `KNOWN_OAK`, `UNKNOWN_SHRUB`, `mockSpeciesPage()`) | `e2e/mocked/mocks/*.ts` (`interventions.ts`, `sites.ts`, `team.ts`, `species.ts`) | F4 to F9, F12 |
| A `users/me` that answers as a new user until onboarding or a domain join is sent, workspaces of each type, and a domain match (**done**: `mockNewUserSession(api, { match })`, `mockAddProject(api)`, `NEW_USER`, `ONBOARDED_PROJECT`, `CREATED_PROJECT`, `PLATFORM_WORKSPACE`, `DEV_WORKSPACE`, `DOMAIN_MATCH`) | `e2e/mocked/mocks/onboarding.ts` | F10 |
| A route for `PUT /api/upload-image` that returns `{ success: true }` and records calls, plus a presign mock (**done**: `mockImageUpload(page, baseURL, { status })`, `mockPresign(api)`, `mockPresignRefused(api)`) | `e2e/mocked/mocks/uploads.ts` | F4, F11 |
| Small test files: a Polygon GeoJSON, a KML, a Point GeoJSON, a valid and an invalid CSV, a tiny PNG (PNG **done** as `TINY_PNG` in `uploads.ts`; GeoJSON and KML **done** as `geojsonFile()` and `kmlFile()` in the F4 and F6 specs; CSVs not yet) | A buffer passed to `setInputFiles`, built by a `<thing>File()` helper in the spec (made up, never real coordinates of a real project) | F4, F6, F7 |
| API key status, none and exists, and a made-up key (**done**: `NO_API_KEY`, `EXISTING_API_KEY`, `NEW_API_KEY`, `GENERATED_API_KEY`) | `e2e/mocked/mocks/project-settings.ts` | F11 |
| `page.clock` for the 5s retry loop, the 2s post-success timers and the 30s overview poll | in the spec | F3, F8 |
| A `page.on('dialog')` handler for the few `window.alert` calls | in the spec | F11 (profile) |

Rules that carry over from the strategy doc: find elements by role, label and
text; add a `data-testid` only when that fails (many icon buttons have no
name, listed per flow). Never wait for network idle. Never copy a real API
response into the repo.

---

## F1. A returning user lands on their project

**Purpose.** Every visit starts here. If the bootstrap breaks, nothing else
works. This is test 2 in the strategy doc; its steps are there.

**What you learn.** How a page load works end to end: auth token, bootstrap
calls, stores, the project layout guard, the overview and the sidebar.

**User journey**

1. Open `/`.
2. The app loads the user and their projects, then goes to
   `/project/<primaryProjectUid>/overview`.
3. The sidebar shows the project, the nav groups and the user. The overview
   shows four stat cards and, for owners and admins, the recent activity panel.

**Pages and components**

- `app/(standalone)/page.tsx` (the `/` redirect)
- `app/dashboard/DashboardClientLayout.tsx` (`initializeApp`, the bootstrap)
- `app/(dashboard)/project/[projectUid]/layout.tsx` (uid guard, store hydration)
- `overview/component/Overview.tsx`, `StatCardsContainer.tsx`,
  `RecentAdditionsComponent.tsx`, `GlobalMap.tsx`
- `component/sidebar/DashboardSidebar.tsx`, `component/header/NotificationIcon.tsx`

**API**

| Call | Notes |
|---|---|
| `GET users/me` | No `primaryWorkspaceUid` means `/onboard`; no `primaryProjectUid` means `POST projects/personal` first |
| `GET projects` | `data.projects[]` and `data.workspaces[]` |
| `GET workspace/my` | Non-empty shows the "Workspace" sidebar item |
| `GET notifications?page=1&limit=10` | Once, no polling |
| `GET analytics/project-kpis/<uid>` | Polled every 30s |
| `GET analytics/recent-additions/<uid>?page=1&limit=10` | Owner and admin only, polled every 30s |
| `GET interventions/<uid>/map/all`, `GET projects/<uid>/sites/map` | Map data |
| `POST workspace/primary` | Only if the project's workspace is not the selected one |

**Logic and state**

- `useUserStore.user`, `useProjectStore.projects`, `selectedProject`,
  `selectedWorkspce` (sic).
- The layout renders the page only after `selectedProject.uid` matches the URL.
- Overview gates "Live activity" and "Recent interventions" on owner or admin,
  by hand (`Overview.tsx`).

**Scenarios**

1. Owner lands on the overview. Stat titles "Trees Planted", "Species
   Planted", "Restoration Area", "Active Contributors" show test values. No
   `POST projects/personal`, no unmocked call.
2. A user with no `primaryProjectUid` gets `POST projects/personal`, then a
   second `GET users/me`, then lands on the new project.
3. A contributor lands and sees no "Recent interventions" panel and no
   `recent-additions` call.
4. Notifications: the bell shows the unread count; "Mark all read" sends
   `PATCH notifications/mark-all-read`.

**Edge cases**

- The tree count grows between polls: a toast "N new trees added" shows. Needs
  `page.clock` to jump 30s. Optional.
- `primaryProjectUid` not in the projects list lands on "Project not found".

**Prerequisites:** overview mocks, a contributor variant of the project.

**Status**

| Scenario | Layer 1 (mocked) | Layer 2 (full stack, local) |
|---|---|---|
| 1. Owner lands on the overview | Not written | **Done**, `fullstack/specs/landing.spec.ts` |
| 2. No `primaryProjectUid` | Not written | Not planned: needs a user with no main project, and it writes |
| 3. Contributor lands | Not written | Not written: needs a contributor account. The spec already switches its checks on the role it reads |
| 4. Notifications | Not written | Unread count next (read only). "Mark all read" writes, so it waits for agreement |

What the Layer 2 test learned, for whoever writes the Layer 1 version:

- The real `users/me` sends `displayName` and no `name`, and `firstName` /
  `lastName` can be `null`. The mock `USER` in `session.ts` has `name`, which
  is why the sidebar name bug below (#1137) never showed with mocks.
- On a project with no data all four stats read 0, which is also what the
  cards show when the KPI call fails. Check that the page's KPI request
  returned 200, not only the values.
- Locators that work: the sidebar is `[data-slot="sidebar"]`; a stat card is
  `[data-slot="card"]` filtered by its heading (`getByRole('heading', { name:
  'Trees Planted' })`), and its value is the first `p`. The owner and admin
  panel shows as a "Live activity" button; the "Recent interventions" panel is
  mounted but zero-width until it is opened.

---

## F2. Deep links, unknown projects and the project switcher

**Purpose.** Shared links and bookmarks must open the right project. The
routing migration (`URL-ROUTING-MIGRATION.md`) lists these as never checked
at runtime. Covers tests 3 and 4 and scenario 12 in the strategy doc.

**What you learn.** How the URL picks the project, how the switcher writes the
URL, and how the legacy `/dashboard/*` stubs work.

**User journey**

1. Open `/project/p_second/settings` from a shared link.
2. Use the sidebar project switcher to pick another project.
3. Open a project id you have no access to.
4. Open an old `/dashboard/...` bookmark.

**Pages and components**

- `(dashboard)/project/[projectUid]/layout.tsx`
- `DashboardSidebar.tsx` (switcher, `selectOrg` call)
- `lib/projectRoutes.ts` (`subpageFromPath`, `projectHref`)
- `component/LegacyProjectRedirect.tsx`, `app/dashboard/page.tsx`

**API:** the bootstrap, plus `POST workspace/primary` with
`{ workspaceUid, projectUid }` when the switch crosses workspaces, plus the
target page's own calls (settings: `GET projects/<uid>`,
`GET projects/<uid>/images`).

**Logic and state**

- The switcher keeps only the first path segment:
  `/project/a/forms/123` becomes `/project/b/forms`.
- It does not re-check the role on the new project.
- A non-200 from `workspace/primary` shows "Something went wrong" and stays.

**Scenarios**

1. Deep link to the second project's settings shows its data, and the switcher
   shows its name.
2. Switch from `/project/p_main/sites` to the second project: lands on
   `/project/p_second/sites`.
3. Switch across workspaces: `POST workspace/primary` has the right body.
4. Unknown uid: "Project not found", then "Go to dashboard" ends on the main
   project's overview.
5. Legacy links (strategy doc, test 4): expected to fail today, see Bugs.

**Edge cases:** a failed `workspace/primary` keeps the user where they were;
`?project-invite=` on a project route leaves the project list empty (#1143).

**Prerequisites:** a second project; a second workspace only for scenario 3.

**Status** (Layer 1 in `mocked/specs/project-links.spec.ts`, Layer 2 in
`fullstack/specs/project-links.spec.ts`)

| Scenario | Layer 1 (mocked) | Layer 2 (full stack, local) |
|---|---|---|
| 1. Deep link to the second project's settings | **Done** | **Done**. Skips unless the account has a second project in its main project's workspace |
| 2. Switch within one workspace keeps the section | **Done** | Not written |
| 3. Switch across workspaces | **Left out on purpose** (workspace work is a separate task). Needs a second workspace in the session mock | Not planned: `POST workspace/primary` changes the account's main workspace |
| 4. Unknown uid, then "Go to dashboard" | **Done** | Not written |
| 5. Legacy links | **Done**. `/dashboard/overview` and `/dashboard/settings` are `test.fail()` (they spin forever, #1142); `/dashboard?project-invite=` passes | Not written |
| Edge: failed `workspace/primary` | **Left out** with scenario 3: within one workspace the switch never calls it | Not planned |
| Edge: `?project-invite=` on a project route | **Done**. The modal opens (normal test); the page behind it loading is `test.fail()` (#1143) | Not written |

What writing it taught, for later flows:

- **Both projects sit in one workspace on purpose.** The switcher only calls
  `POST workspace/primary` when the workspace changes, and that call has no
  mock, so the unmocked-call guard proves it was never made.
- **A deep link races the bootstrap.** `DashboardClientLayout` selects the
  user's main project while the project layout selects the one in the URL.
  The URL wins today, but if it ever lost, the settings page would load
  p_main behind a p_second URL. The deep link test checks that
  `GET projects/p_main` is never called, not only what the page shows.
- **Check `test.fail()` tests for the right failure.** `test.fail()` passes on
  any failure, a broken mock included. Each one here was run with the JSON
  reporter to see that it fails where the bug says: the URL stays on
  `/dashboard/...`, and "Trees Planted" never shows behind the invite.
- Locators that work: the switcher is the sidebar button whose name holds the
  project name; projects in the open list are buttons with the exact project
  name. The settings "Project name" field has a real label, so
  `getByLabel('Project name')` works. An empty sites list shows "No sites
  found".
- The switcher keeps only the first path segment, and the role is not
  re-checked on the new project. Neither has its own test: the first needs a
  nested page with its own mocks (forms), the second belongs to F12.
- **The Layer 2 deep link test is read-only by force, not by care.** It routes
  every non-GET `/api/server/` request, aborts it and fails the test, so a
  page that starts writing cannot change the real account. It reads the
  expected name, slug, workspace and role from the API as the same user, and
  checks that the page's own `GET projects/<uid>` returned 200: empty fields
  alone would also pass on a failed load.

---

## F3. Session error screens

**Purpose.** When the session is broken, users must see a clear way out, not
a spinner. Scenario 11 in the strategy doc.

**What you learn.** The error branches of the bootstrap and how to control
timers in a test.

**User journey:** open any project page while the server refuses or fails.

**Pages and components:** `DashboardClientLayout.tsx` (error screens and
`handleError` retry loop).

**API:** `GET users/me` answering `fail(401|403, ..., code)` or
`fail(500)`; `GET projects` answering non-200 (meant to retry too, but today it
does not, see Bugs).

**Logic**

- 401 or 403 from `users/me` shows the error at once, no retry.
- Any other failure retries 3 times, 5s apart, then shows "Error Occurred".

**Scenarios**

1. `email_not_verified`: heading "Verify your email", the email from the
   token, buttons "I have verified, check again" and "Sign in with a different
   account".
2. Another 403 code: "Error Occurred" and "Sign in again".
3. `users/me` returns 500 four times: with `page.clock`, "There was an error
   while loading your dashboard" shows after the third retry, with exactly 4
   calls made. "Try Again" starts the loop again.
4. The server recovers on the second call: the page loads normally.

**Edge cases:** "I have verified, check again" calls the Auth0 silent login;
the stub answers `login_required`, which logs out. Assert the logout request.

**Prerequisites:** `page.clock`.

**Status** (Layer 1 in `mocked/specs/session-errors.spec.ts`; no Layer 2 planned,
since a real server cannot be made to fail on cue)

| Scenario | Layer 1 (mocked) |
|---|---|
| 1. `email_not_verified` | **Done** |
| 2. Another 401 or 403 code: "Sign in again" logs out | **Done**, for both 401 and 403 |
| 3. `users/me` 500: error after 3 retries, "Try Again" runs 3 more | **Done** |
| 4. The server recovers on a later call | **Done**, after two 500s and after two 503s |
| Edge: "I have verified, check again" when the Auth0 session has ended | **Done**. Logs out |
| Edge: "I have verified, check again" when it works | **Done**. Gets a new token with no full sign in, then loads the dashboard |
| Extra: each retry fires exactly 5s after the failure | **Done** |
| Extra: a network failure, a 502 HTML page, cut-off JSON in a 200 and a 200 with no user | **Done**. All handled like a 500 |
| Extra: a double click on "Try Again" | **Done**. Sends one request, not two |
| Extra: a reload after the error screen | **Done**, with the server still down and with it back |
| Extra: "Sign out" and "Sign in with a different account" | **Done**. Both log out and go to login |
| Extra: `projects` answers 500 | **Done** as `test.fail()`. It is never retried (#1151, see Bugs) |

What writing it taught, for later flows:

- **Step the fake clock, do not jump it.** The retry timer starts only once
  the failed response has been read, and that happens in real time. One 5s
  `fastForward` can run before the timer exists and skip nothing.
  `advanceClockUntilCallCount` in `e2e/mocked/helpers/fake-clock.ts` steps 1s at a time
  until the next call lands. It proves the call happened, not when, so the 5s
  delay has its own test.
- **Never sync on a console log.** CI runs a production build, and
  `removeConsole` in `next.config.ts` strips every `console.*` call from it,
  so a test that waits for a log line passes locally (dev mode) and times out
  in CI. To time the retry delay, the test pauses the fake clock, waits for the
  call to reach the mock, then waits 500ms of real time for the app to start
  its timer. Real time does not move a paused clock, so the 5s still measures
  exactly.
- **`test.fail()` checked with the JSON reporter.** The `projects` test fails at
  the clock step (1 `projects` call, never 2), which is where the bug says, not
  at a mock.

---

## F4. Record a single-tree intervention

**Purpose.** The core of the product: a field worker records a tree that was
planted. The strategy doc listed this for the full-stack layer because it was
not clear how a location is entered. It is clear now: coordinates can be typed,
so the flow fits the mocked layer.

**What you learn.** The biggest form in the app, how its payload is built,
species search, image upload, and the upload modal.

**User journey**

1. From "Interventions", click "New Intervention" (top bar), or open
   `/project/<uid>/new-intervention`.
2. Keep the type "Single Tree Registration" (the default).
3. Optionally pick a site in "Site (Optional)".
4. Search a species in "Search for species..." and pick it.
5. Under "Location", type latitude and longitude, then click "Set Location".
6. Fill "Planting Date", "Height (m)", "Width/DBH (cm)", and an optional tag.
7. Choose an image.
8. Click "Create Intervention". The upload modal shows "Upload Successful!".
9. Click "Done". The app goes back to the previous page.

**Pages and components**

- `new-intervention/page.tsx`
- `components/SpeciesSelector.tsx`, `components/LocationSelector.tsx`,
  `component/InterventionSelectMap.tsx` (typed coordinates at about line 1050),
  `components/InterventionFileUpload.tsx`
- `InterventionUploadModal.tsx`
- `utils/validation.ts`, `utils/payloadBuilder.ts`, `constants.ts`

**API**

| Call | Notes |
|---|---|
| `GET projects/<uid>/sites` | Fills the site `<select>` |
| `GET scientific-species/search?name=` | Debounced 300ms; global species, not project species |
| `POST users/presign-url`, then `PUT /api/upload-image` | Only with an image |
| `POST interventions/projects/<uid>/web` | The save. Planning mode uses `.../web/plan`; many planned single trees use `.../web/plan/bulk-single` |
| `GET interventions/<uid>/sites/<siteUid>/map` | Only when the existing interventions overlay is on |

**Key logic and state**

- Role gate: owner, admin, contributor. Others see "You don't have permission
  to create interventions..." and a disabled submit.
- Changing the type resets species and geometry.
- Types that allow both shapes start in Polygon mode. Click "Point" first to
  see the coordinate inputs. Single tree is Point only.
- Validation for single tree: species, location and image required; height
  and width above 0, at most 200, at most 2 decimals; tag at most 100 chars.
  Errors list under "Please fix the following errors:".
- Payload: `{ type, captureMode: 'off-site', geometry, registrationDate,
  interventionStartDate, interventionEndDate, treeCount, species, tag, height,
  width, image?, plantProjectSite?, metadata }`.
- No store write: the form is local state. The list page refetches on return.

**Scenarios**

1. Happy path: the `POST .../web` body has the right type, a Point geometry
   with `[lng, lat]` in that order, the species, and the image file name from
   the presign mock.
2. Submit with nothing filled: the error list names the missing fields and no
   `POST` is sent.
3. Height 250 or 1.234: a validation error.
4. Server failure: the modal shows "Upload Failed" and "Try Again" sends the
   `POST` again.
5. Observer opens the URL: the permission text shows and submit is disabled.
6. Planning mode ("Toggle planning mode"): no image section, and the `POST`
   goes to `.../web/plan`.

**Edge cases**

- Multi tree with a Polygon from a GeoJSON file (`InterventionFileUpload`
  accepts `.geojson`, `.json`, `.kml`). Good second test.
- A Point file uploaded for a type that only takes a polygon is refused.
  Today a multi tree takes one (#1157, see Bugs).
- Unknown species ("Unknown Species" then "Add Species") is sent with
  `isUnknown`.

**Prerequisites:** presign and upload-image mocks, a tiny PNG (`TINY_PNG`), a
GeoJSON built in the spec as a buffer (`geojsonFile()`), a species search mock.

**Status** (Layer 1 in `mocked/specs/new-intervention.spec.ts`; no Layer 2
planned, since every scenario writes)

| Scenario | Layer 1 (mocked) |
|---|---|
| 1. Happy path, from the list's top bar, with a site and a tag | **Done**. Checks the presign and upload calls, the full body, and that "Done" goes back to the list with one `POST`, not two. Every success test checks for exactly one save |
| 2. Submit with nothing filled | **Done** |
| 3. Height 250 or 1.234 | **Done**, plus width 0. 1.234 is refused by the browser, not the app (see below) |
| 4. Server failure, then "Try Again" | **Done**. One retry sends exactly one more `POST`, and one more presign and upload (see below) |
| 5. Observer opens the URL | **Done** |
| 6. Planning mode | **Done**. No image, no presign, `POST` to `.../web/plan` |
| Edge: multi tree with a Polygon from a GeoJSON file | **Done**. Sends a `FeatureCollection` and the summed tree count |
| Edge: a file of the wrong shape is refused | **Done** for a Polygon on a single tree. A Point on a multi tree is **done** as `test.fail()` (#1157) |
| Extra: a single tree takes a Point GeoJSON file | **Done**. Sent as a `FeatureCollection` with one feature, not a bare Point |
| Edge: unknown species | **Done** |
| Extra: `scientificSpeciesUid` holds the species uid | **Done** as `test.fail()` (#1156) |

Not covered: the existing interventions overlay (`GET .../sites/<siteUid>/map`),
bulk planned single trees (`.../web/plan/bulk-single`, needs map clicks), and a
KML file.

What writing it taught, for later flows:

- **The browser validates before the app does.** The height and width inputs
  have `step="0.01"`, and the form has no `noValidate`, so 1.234 stops the
  submit with the browser's own tooltip. The app's "can have maximum 2 decimal
  places" message can never show. Check `validity` on the input, not the error
  list.
- **Many labels on this form are not tied to their inputs.** "Height (m)",
  "Latitude:" and the rest have no `htmlFor`, so `getByLabel` finds nothing.
  The specs use placeholders, and `name` for the coordinates.
- **The modal's buttons sit inside the `<form>` with no `type`.** "Done" and
  "Try Again" also submit the form. Today that does no harm (the modal starts a
  save only when it opens), and the tests count `POST`s to keep it that way.
- **File inputs take a buffer.** `setInputFiles({ name, mimeType, buffer })`
  works for the dropzone too, so small made-up files can live in the spec next
  to the test that reads them.
- **"Try Again" uploads the image again.** `handleRetry` runs the whole submit,
  so each try asks for a new presign and sends a new `PUT /api/upload-image`.
  The test pins it as today's behaviour, two of each after one retry. Each
  retry leaves one unused file in storage; that is a choice, not a filed bug.
- **The type cards hide their radio.** Each radio is `sr-only` inside a
  `<label>` card, and the card takes the click, so `.check()` on the radio
  times out. Click the card text, then assert the radio with `toBeChecked()`.
  Do not use `force: true`.

---

## F5. Find and manage interventions

**Purpose.** After recording comes checking and fixing. Managers use this list
every day.

**What you learn.** How UI filters turn into query parameters, infinite
scroll, the detail panel, and several kinds of edit modals.

**User journey**

1. Open "Interventions".
2. Search by HID, filter by type, site or capture mode, pick a date range in
   the top bar.
3. Open an intervention to see its species, sample trees and details.
4. Edit the description or the species count, or delete it.
5. Select many and assign them to a site, or change their start date.

**Pages and components**

- `intervention/page.tsx`, `component/InterventionsPanel.tsx`,
  `InterventionCard.tsx`, `InterventionDetails.tsx`
- `EditInterventionModal.tsx`, `SpeciesEditModal.tsx`, `TreeCard.tsx`,
  `EditTreeModal.tsx`, `BulkUpdateModal.tsx`, `BulkStartDateEditModal.tsx`
- Store: `useInterventionFilterStore` (date range)

**API**

| Call | Notes |
|---|---|
| `GET interventions/projects/<uid>?page&limit=20&searchHid&type&captureMode&projectSiteId&interventionStartDate&...` | Empty params are dropped. Response `data.intervention[]`, `data.pagination` |
| `GET projects/<uid>/sites` | For the site filter |
| `PUT interventions/<iUid>/<uid>` | Inline description, body `{ interventionUid, prjid, field: 'description', value }` |
| `PUT interventions/<iUid>/<uid>/<speciesUid>` | Species count, `{ speciesCount, scientificSpeciesId? }` |
| `POST .../edit/validate`, then `PUT interventions/<iUid>/<uid>/edit` | Edit modal; success needs `success: true` in the body |
| `DELETE interventions/<uid>/<iUid>` | Delete |
| `PUT interventions/projects/<uid>/start-date/bulk` | Bulk start date |
| `PUT interventions/trees/<hid>/<uid>/edit`, `POST .../remeasure` | Tree edit and remeasurement |

**Logic and state**

- The list fetches twice on mount (two effects). Assert on the last call, not
  the count.
- `?id=<uid>` deep links to one intervention; if it is not on page 1, a second
  call asks for it with `limit: 1`.
- Edit and Delete show for owner and admin only. The inline description edit
  and the tree edit button are not gated.
- The server lets only owner, admin and contributor read the list
  (`@ProjectRoles` on `GET interventions/projects/:id`), though the sidebar
  shows "Interventions" to observers too. An observer gets a 403 and the
  "Error Loading Interventions" state, so the role gate is tested with a
  contributor.
- The status badge shows `planned` as `completed` (`lib/interventionStatus.ts`).

**Scenarios**

1. Filters: picking a type and a site sends `type=` and `projectSiteId=`;
   "Clear all filters" drops them. The search sends `searchHid` after the
   500ms debounce.
2. Date preset "This Month" sends the matching start and end dates (freeze the
   clock).
3. Deep link `?id=` opens that intervention's detail.
4. Delete as owner: the dialog "Delete Intervention", then the `DELETE` call,
   then a refetch.
5. Contributor (see above for why not observer): no Edit or Delete buttons.
6. Bulk start date: two selected, the `PUT` body lists both uids.
7. Empty project: the empty state offers "Create Intervention".

**Edge cases**

- Scroll to load page 2: pages are appended and de-duplicated by uid.
- Bulk assign site sends one `PUT` per intervention. A failure in the middle
  now lists the failed HID with the server's message (this was a bug when the
  plan was written; it is fixed).

**Prerequisites:** an intervention data builder with species and sample trees.

**Status** (Layer 1 in `mocked/specs/interventions.spec.ts`, mocks in
`mocked/mocks/interventions.ts`; no Layer 2 yet)

| Scenario | Layer 1 (mocked) |
|---|---|
| 1. Filters and search | **Done**. Type and site become `type=` and `projectSiteId=` (the site's numeric id); "Clear all filters" drops both. The HID search, typed key by key, sends only the full term. Plus capture mode |
| 2. Date preset "This Month" | **Done** with `page.clock.setFixedTime`: `2026-06-01` to `2026-06-30`, and "All Time" drops both |
| 3. Deep link `?id=` | **Done** for an intervention not on page 1 (a second call with `{ uid, limit: 1 }`). On page 1 it is **done** as `test.fail()` (#1166) |
| 4. Delete as owner | **Done**: one `DELETE`, a refetch, the row gone, nothing selected. Plus a refused delete shows the server's message, keeps the dialog open, sends no refetch and keeps the row |
| 5. Contributor: no Edit or Delete | **Done**, with an owner guard that sees them. The species edit button is gated the same way |
| 6. Bulk start date | **Done**: one `PUT` with both uids in list order, the other type locked out |
| 7. Empty project | **Done**, "Create Intervention" opens the form. A failed load shows "Error Loading Interventions" instead, and Retry loads the list |
| Edge: page 2 by scrolling | **Done**. Page 2 overlaps page 1 by one row; the list shows 25, not 26 |
| Edge: bulk assign site | **Done**: one `PUT .../edit` per intervention with `{ siteUid }`, and a failure names the HID. Cancel sends nothing, keeps the selection, and the picker resets on reopen |
| Extra: detail | **Done**: species, sample trees, site, and a click moves `?id=` |
| Extra: inline description edit | **Done** for the body. Escape cancels: no `PUT`, the old text stays and comes back on reopen. A refused edit is **done**: the alert says it failed, the editor stays open with the typed text, and no success toast shows (#1167, fixed) |
| Extra: species count edit | **Done**: `{ speciesCount, scientificSpeciesId }` |

Not covered: the Edit modal (`edit/validate`, then `.../edit`), tree edit and
remeasurement, the flag and sort toggles, shift+click range select, and the
observer's 403 state (waits on the role question).

What writing it taught, for later flows:

- **A stale closure decides what is selected.** `fetchInterventionData` reads
  `selectedIntervention` from the render that started it. That is why the
  deep link loses (see Bugs), and why a real delete leaves nothing
  selected. Assert what is selected after any action that refetches.
- **Icon-only buttons need a fallback.** The inline description's edit, save
  and cancel buttons have no name or title. The spec finds them by position
  inside the field. An `aria-label` on each would let it use `getByRole`.
- **Shapes differ per route.** The comprehensive edit returns its own
  envelope (`success`, `statusCode`), so it passes through the interceptor
  untouched; the species route returns `{ success, message, data }` with no
  `statusCode`, so it is wrapped. Mock each the way the controller sends it.

---

## F6. Create and edit a site from a file

**Purpose.** Sites are the places interventions sit in, and setting one up is
an early step for every project. A file upload avoids drawing on the map.
Scenario 8 in the strategy doc; it fits the mocked layer.

**What you learn.** GeoJSON and KML handling, site detail, and site access.

**User journey**

1. On "Sites", click "Add Site" (owner and admin only).
2. Fill "Enter site name", pick a site type, fill the description.
3. Upload a Polygon GeoJSON or KML. "Location selected" shows.
4. Click "Create Site". The app goes back to the sites list.
5. Select the site, click "Edit", change the name, "Save".
6. Click "Manage" under Access, grant a member access.

**Pages and components**

- `newsite/page.tsx`, `component/GeoJSONfileupload.tsx`, `component/MapSelect.tsx`
- `sites/page.tsx`, `sites/component/SitesPanel.tsx`, `SiteDetails.tsx`,
  `SiteAccess.tsx`

**API**

| Call | Notes |
|---|---|
| `POST projects/<uid>/sites` | `{ name, description, location: FeatureCollection, status }` |
| `GET projects/<uid>/sites` | The list |
| `PUT projects/<uid>/sites/<siteUid>` | `{ name, description, geoJSON? }`; geometry only when changed |
| `GET projects/<uid>/sites/<siteUid>/members` | Reads `data.data[]` |
| `POST .../access/grant`, `POST .../access/revoke` | `{ memberUid }` |
| `POST .../sync-ttc` | Only on the `platform-projects` workspace, owner or admin |

**Logic and state**

- The new site form labels have no `htmlFor`; use placeholders.
- The upload takes `.kml`, `.geojson`, `.json` up to 10MB, Polygon only. KML
  is converted with `@tmcw/togeojson` and altitude is dropped.
- The submit button stays disabled until name, description and geometry are
  set.
- The site save is optimistic and ignores the response.

**Scenarios**

1. Happy path with GeoJSON: the `POST` body holds the FeatureCollection and
   the chosen status.
2. Same with KML: the body geometry has no altitude.
3. A Point file: "Point geometry is not supported. Only Polygon geometry is
   allowed." and submit stays disabled.
4. A broken JSON file: "Invalid JSON format." and "Try Again".
5. Edit name: the `PUT` body has the new name and no `geoJSON`.
6. Site access: grant through "Confirm Action", the grant call, then a refetch.
7. Sites list filters: search by name, status filter, sort.

**Edge cases**

- Save fails with 403: the UI still shows the new name. Reviewed and judged
  not a bug (2026-12-03), so there is no test for it.
- Contributor: no "Add Site" in the top bar, but `/newsite` by URL still works.

**Prerequisites:** Polygon GeoJSON, KML and Point GeoJSON, built in the spec
as buffers (`geojsonFile()`, `kmlFile()`), a site and member data builder.

**Status** (Layer 1 in `mocked/specs/sites.spec.ts`, mocks in
`mocked/mocks/sites.ts`; no Layer 2 yet, see below)

| Scenario | Layer 1 (mocked) |
|---|---|
| 1. Happy path with GeoJSON | **Done**, from the top bar's "Add Site". Checks the exact body (the server DTO forbids unknown fields), the chosen status, the toast, the return to the list, and that the refetched list shows the new site |
| 2. Same with KML | **Done**. The geometry is compared with `toEqual`, so any altitude fails it |
| 3. A Point file | **Done** |
| 4. A broken JSON file | **Done**, plus "Try Again" then a good file |
| 5. Edit name | **Done**. The body is exactly `{ name, description }`. A long description cut to two sentences is **done** as `test.fail()` (#1159) |
| 6. Site access grant | **Done**. One grant call with `{ memberUid }`, a list refetch, and the member moves to "Has Access" |
| 7. Sites list filters | **Done**: search, status filter, sort by area both ways, newest first by default |
| Extra: a failed create | **Done**. The server sends a 201 with `statusCode: 500` in the body; the toast shows and the form keeps its values |
| Extra: a new file while editing | **Done**. The `PUT` body carries `geoJSON` |
| Edge: contributor | **Done** for "no Add Site". `/newsite` by URL is not tested: the server lets a contributor with the `add_site` extra permission create a site, so the intended UI is unclear |
| Edge: save fails with 403, UI keeps the new name | Not tested: reviewed and judged not a bug |

Not covered: drawing on the map, revoke access, the TTC sync buttons
(platform workspace only), and the area limit (`maxAreaHa` is never read).

**Layer 2:** worth one test later (create from a GeoJSON file and read it
back), but there is no site delete route, so each run leaves a site behind,
and a project in `platform-projects` with `OLD_BACKEND_URL` set pushes the new
site to TTC. Settle cleanup before writing it.

What writing it taught, for later flows:

- **StrictMode doubles list loads in dev.** The sites page fetches its list
  twice on mount under `npm run dev`, but once in the CI build. Never assert an
  exact count of a page's load calls. Count from just before the action, or
  prove the refetch by what the list shows.
- **`router.back()` leaves the app on a deep link.** The new site page goes
  back after a save. Opened by URL, as most tests do, that lands on a blank
  page and the toast is gone. Start from the list when a test needs what comes
  after the save.
- **A server error can arrive as a 201.** `createSite` catches its errors and
  returns them as the body. Mock it with `rawResponse({ status: 201, ... })`
  to keep the real wire shape; `fail()` would send a real 500.
- **The site description is cut before it is edited.** The list keeps only the
  first two sentences, and the edit sends that text back. Mock descriptions are
  one sentence so the guard test is not hit by it (see Bugs).

---

## F7. Bulk upload interventions from a CSV

**Purpose.** Large projects bring data in bulk. One wrong column can create
hundreds of bad records. Scenario 9 in the strategy doc; the happy path fits
the mocked layer, the rules belong in unit tests.

**What you learn.** File parsing in the browser, the validation table, and a
multi-step flow that posts on mount.

**User journey**

1. Open "Bulk Upload". Step "Site": pick a site, "Continue".
2. Step "Upload": choose a CSV, "Continue to next step".
3. Step "Validate": see the table, fix a row inline if needed, "Continue to
   upload".
4. Step "Success": the upload starts at once and shows "Upload successful".

**Pages and components**

- `bulkupload/page.tsx`, `component/SelectProjectSite.tsx`,
  `component/InfoSection.tsx`, `component/DataValidation.tsx`,
  `component/UploadSuccess.tsx`
- The custom format path (`bulkupload/custom-format/`) is a separate, later
  test.

**API**

| Call | Notes |
|---|---|
| `GET projects/<uid>/sites` | Step 1 |
| `POST interventions/projects/<uid>/bulk` | Step 4, body is an **array** of interventions with Point geometry `[lng, lat]` |

The `bulkIntervention` URL in `api.url.ts` (`/prokects`) is dead; nothing uses
it.

**Logic and state**

- Accepts `.csv`, `.tsv`, `.xlsx`. Dates are day first (`DD/MM/YYYY`).
- Rules: Single needs exactly 1 species and 1 tree; Multi needs more than 1
  tree; latitude and longitude in range; start date not in the future; end
  date not before start.
- The continue button reads "Fix N errors to continue" while rows are invalid.
- Local state only, no store.

**Scenarios**

1. Happy path: 2 rows (one Single, one Multi). The `POST` body has 2 items with
   the right types, dates and coordinates.
2. A CSV with one bad row: "Fix 1 errors to continue" and no `POST`.
3. Fix the row inline: the button turns into "Continue to upload".
4. A `.xls` file is refused with "Please upload an Excel (.xlsx) or CSV file."
5. A file with only headers: "That file has no data rows".
6. Server failure: "Upload failed" and "Retry upload" posts again.

**Edge cases**

- "Go to interventions" after success goes to `/project/undefined/intervention`
  (known issue in the strategy doc). **Done** as `test.fail()`, #1213.

**Prerequisites:** a valid and an invalid CSV, built in the spec as buffers
(a `csvFile()` helper) from the "Download template" columns (**done**). An
`.xlsx` built the same way with `write-excel-file/node` (an `xlsxFile()`
helper, already a dependency) (**done**).

**Status** (Layer 1, `mocked/specs/bulk-upload.spec.ts`, 2026-12-18). 18 tests,
four of them `test.fail()` for known bugs:

| Scenario | Layer 1 (mocked) |
|---|---|
| 1. Happy path | **Done**, from the top bar's "Bulk Upload". Checks the type, project, site, dates (UTC), `[lng, lat]` geometry, tree count, species and a unique `clientId` per row. Also: with no site picked, rows are sent without `plantProjectSite`. A Multi row with one species is **done** as `test.fail()` (#1218) |
| 2. One bad row | **Done**. "Fix 1 errors to continue" is disabled, the errors dialog names the rule, the "Errors" tab shows only that row, and nothing is posted |
| 3. Fix the row inline | **Done**. Also: deleting the bad row uploads the rest |
| 4. A `.xls` file | **Done**, but the message is "The old .xls format is not supported. Save the file as .xlsx or .csv and try again." "Please upload an Excel (.xlsx) or CSV file." is for a file that is not a spreadsheet, also **done** |
| 5. Only headers | **Done**. Stays on the upload step |
| 6. Server failure and retry | **Done** three ways: a refused upload shows the server's reason and the retry sends the same `clientId`s; a network failure, then a retry where one row is `already_uploaded`, counts both as saved; a partial save lists the failed row by its sheet ID, and "Retry failed rows" sends only that row |
| Extra: a file over 10MB | **Done**. The error shows and there is no Continue button. The plan listed this as a bug, but the flow does not go on |
| Extra: a valid `.xlsx` | **Done**. Real date and number cells, headers padded with spaces. One POST whose dates, geometry and cells match the CSV test. Fails if date cells stop being read as `DD/MM/YYYY` (checked by switching the reader to `iso`), if padded headers stop being trimmed, or if a `read-excel-file` upgrade changes what is read |
| Extra: sites fail to load | **Done**. "Try again" loads them |
| Edge: "Go to interventions" | **Done** as `test.fail()`, #1213 |
| Extra: the summary names the project | **Done** as `test.fail()`, #1213 |
| Extra: plant diameter sent as width | **Done** as `test.fail()`, #1216 |

Not covered: `.tsv` files, the custom format path
(`bulkupload/custom-format/`), and the full set of validation rules (those
belong in unit tests). Site cards are picked by their heading inside the card
until #1219 gives them a role.

---

## F8. Grow the team: invite, accept, change role

**Purpose.** Projects are run by teams. Invites are how a project grows and
roles are how access is controlled. Scenarios 6 and 14 in the strategy doc.

**What you learn.** The Team page, the invite modal, how an invite link is
accepted on any page, and the reload after accepting.

**User journey**

1. Owner opens "Team", clicks "Invite User", fills "Email address", picks a
   role, "Send invitation".
2. Owner opens a member row, changes the role, "Save changes".
3. Owner removes a member ("Remove user", then "Remove").
4. The invitee opens `/?project-invite=<token>` and clicks "Accept
   Invitation".

**Pages and components**

- `team/page.tsx`, `team/component/InviteUserModal.tsx`,
  `UserDetailsModal.tsx`, `BulkInviteModal.tsx` (invite links)
- `component/ProjectInviteModal.tsx`, mounted by `DashboardClientLayout`

**API**

| Call | Notes |
|---|---|
| `GET projects/<uid>/allmembers` | `data.members[]` and `data.invitations[]` |
| `GET analytics/<uid>/leaderboard?pageSize=1000`, `GET projects/<uid>/team-activity?limit=20` | Also on load |
| `POST projects/<uid>/invites` | `{ email, message, role }` |
| `POST projects/<uid>/invites/expire` | Cancel an invite, `{ token }` |
| `PATCH projects/<uid>/members/<memberUid>/role` | `{ role }` |
| `DELETE projects/<uid>/members/<memberUid>` | Remove |
| `GET projects/invites/<token>/status` | Invite modal; `.../status/link` for link invites |
| `POST projects/invites/accept` | `{ token }`; `.../accept/link` for link invites |
| `POST projects/invites/decline` | Email invites only |

**Logic and state**

- With `?project-invite` or `?project-link`, the bootstrap stops after
  `users/me` and does not load projects.
- After accept: toast, then after 2s a full reload without the parameter. Use
  `page.clock` or wait for the URL.
- Invite role options: Admin, Contributor, Observer. No Owner.
- After a role change or a removal the page refetches after 2s.

**Scenarios**

1. Invite by email: the `POST` body; "Invitation sent!"; then the pending list
   shows the email.
2. Invalid email: "Email address is invalid" and no `POST`.
3. Change role to Observer: the `PATCH` body.
4. Remove a member: the confirm dialog and the `DELETE` call.
5. Accept an email invite from `/`: accept call, then the reload lands on the
   overview with the projects call made.
6. An expired invite shows "This invitation has expired and can no longer be
   accepted." and only "Close".
7. Decline an email invite: the decline call, then a reload without the
   parameter.

**Edge cases**

- Closing an email invite with the X shows "Project invite declined
  successfully" without calling decline (see Bugs).
- Invite links: "Generate invitation link", the shown URL is
  `<origin>/?project-link=<link>`. Deleting a link just made in the same
  session sends the wrong id (see Bugs).
- Two-user version (inviter and invitee in two browser contexts) belongs to
  the full-stack layer.

**Prerequisites:** a member data builder; invite status data for pending,
expired and accepted.

**Status** (Layer 1, `mocked/specs/team.spec.ts`, 2026-12-09)

| Scenario | State |
|---|---|
| 1. Invite by email | Done |
| 2. Invalid email | Done. Uses `planter@example`: a value with no "@" is blocked by the browser (`type="email"`, no `noValidate`) before the app checks it |
| 3. Change role to Observer | Done. Also: contributor to admin, admin to contributor, observer to contributor, each shown in the table after the refetch; a 400 or 500 keeps the old role and the pending change |
| Bug: picking the role a member already has still sends a `PATCH` (the table shows `Contributor`, the select uses `contributor`) | Not written. Needs an issue number for its `test.fail()` |
| 4. Remove a member | Done. Also: the member leaves the table after the refetch; "Cancel" sends nothing; a 400 or 500 keeps both dialogs open and the member listed |
| 5. Accept an email invite | Done |
| 6. Expired invite | Done |
| 7. Decline an email invite | Done |
| Extra: a failed accept (404 unknown token, 409 already used or cancelled, 500, network) shows the error, keeps the buttons and does not reload | Done |
| Extra: a failed decline (400, 500) shows the error and does not reload | Done. The buttons coming back is a `test.fail()` for #1186 (spinner stays on) |
| Extra: an invite the server cannot find reloads onto the overview | Done. Not checked: the extra "declined successfully" toast on the way out (`handleClose`), which has no issue yet |
| Extra: invite roles have no Owner; owner row has no role select or remove | Done |
| Extra: a failed invite (400, 500, network) shows the error, keeps the form, sends one `POST` and lists nothing | Done |
| Edge: X on an email invite says "declined" without calling decline | Not written. Needs an issue number for its `test.fail()` |
| Edge: invite links, and deleting a link made in the same session | Not written. The delete bug needs an issue number |
| Edge: two users in two browser contexts | Layer 2, not written |
| Accepted invite status | Done: "You have successfully joined this project!" and only "Close" (`ACCEPTED_INVITE`) |

---

## F9. Review a submission on the approval board

**Purpose.** On projects with approval turned on, nothing is final until a
reviewer approves it. Scenario 15 in the strategy doc says to use the modal
buttons rather than drag and drop; this flow does that.

**What you learn.** The review status model, the board columns, comment
threads, and the difference between project and workspace scope.

**User journey**

1. Open "Approvals". Cards sit in "New Requests", "In Review", "Approved",
   "Rejected".
2. Open a new card, click "Start review". It moves to "In Review".
3. Open it again, click "Approve", or "Reject" with a reason.
4. Leave a comment in the discussion.
5. Switch to "Sites" and do the same for a site.

**Pages and components**

- `approvals/page.tsx`, `component/ApprovalBoard.tsx`, `ApprovalColumn.tsx`,
  `ApprovalCard.tsx`, `SiteApprovalCard.tsx`, `ApprovalModal.tsx`
- Types: `packages/shared-core/types/approval.types.ts`

**API**

| Call | Notes |
|---|---|
| `GET approval-board/projects/<uid>/requires-approval` | Read, but the "not enabled" screen is commented out |
| `GET approval-board/projects/<uid>/queue?limit=100&page=1` | Interventions, reads `data.data[]` |
| `GET approval-board/projects/<uid>/sites/queue?...` | Sites |
| `GET approval-board/interventions/<iUid>`, `GET .../threads/current` | When the modal opens |
| `POST approval-board/projects/<uid>/interventions/<iUid>/review` | `{ decision }`, or `{ decision: 'rejected', note }` |
| `POST approval-board/projects/<uid>/sites/<siteUid>/review` | Same for sites |
| `POST approval-board/projects/<uid>/threads/<threadUid>/comments` | Admin comment; field workers use `approval-board/threads/<threadUid>/comments` |

**Logic and state**

- Column mapping: `draft`, `pending` to New Requests; `in_review`,
  `changes_requested`, `in_revision`, `resubmitted` to In Review; `approved`,
  `published` to Approved; `rejected`, `unpublished` to Rejected.
- The only transitions in the UI: pending to in review, in review to approved
  or rejected. Approved and rejected are final.
- Local state in the board; `useApprovalStore` is set but not used.
- After a decision the board reloads its queue.

**Scenarios**

1. Start review on a pending intervention: the `POST` body is
   `{ decision: 'in_review' }`, and the queue is fetched again.
2. Approve: `{ decision: 'approved' }`.
3. Reject: the second "Reject" button stays disabled until a reason is typed;
   the body carries the note.
4. Comment as owner: goes to the admin comment route; the "Internal note"
   checkbox shows.
5. Comment as contributor (direct URL): goes to the field worker route; no
   internal note checkbox.
6. "Mine" filter and search narrow the cards.
7. Sites tab: approve a site.

**Edge cases**

- A contributor or observer still sees "Start review", "Approve" and "Reject"
  (see Bugs). Record today's behaviour in F12 once the rule is agreed.
- The internal note flag is never sent (see Bugs).
- Drag and drop: one optional test, using `page.mouse` with steps, since the
  sensor needs an 8px move. Not worth more.

**Prerequisites:** approval queue data with one card per column, a thread with
comments.

---

## F10. A new user onboards and creates a project

**Purpose.** Every new user goes through this once, and a break here loses
them on day one. Test 5 in the strategy doc. Existing users reuse half of it
to add a project.

**What you learn.** The standalone pages, a mock that changes its answer after
a call, and full reloads in the middle of a flow.

**What changed since this plan was first written** (all read in the code,
2026-12-22):

- **First-time onboarding no longer visits `/create-project`.**
  `POST users/onboarding` creates the project and makes it the user's main
  one, then `window.location.replace('/')` lands on its overview. Sending the
  user on to `/create-project` made a second project with the same name; that
  is fixed.
- **`/create-project` is only the add-project path**, reached from the
  switcher's "Create New Project".
- **There is no terms box.** "Update and Continue" is enabled when the form is
  valid.
- **A domain-join card comes first** when the user's email domain matches a
  project (see "Join by email domain" in the root `CLAUDE.md`).

**User journey**

1. A new user opens `/`. The bootstrap reads `users/me`, finds no main
   workspace and goes to `/onboard` without loading projects.
2. If `GET domain-join/match` offers a project, "Your team is already here"
   shows: "Join <project>" joins as a contributor and lands on it; "Create my
   own project instead" goes on to step 3.
3. "Get started with TreeMapper": type a project name, pick a plan card.
4. "Personal/Organization Use" leads to "Tell us about yourself" (Submit or
   Skip). The other two plans onboard at once.
5. The page reloads `/` and lands on the new project's overview.

Adding a project: switcher, "Create New Project" → `/create-project` → no
`?name`, so `/onboard?flow=add-project` ("Create Project", no survey, no
domain check) → `/create-project?name=...&type=private|platform|development`
→ "Update and Continue" → `/project/<new>/overview` after a 500ms timer.

**Pages and components**

- `(standalone)/onboard/page.tsx`, `components/screenOne.tsx`,
  `screenTwo.tsx`, `joinProjectCard.tsx`
- `(standalone)/create-project/page.tsx`
- `app/dashboard/DashboardClientLayout.tsx` (the `/onboard` redirect, and the
  spinner that remounts the page; see below)

**API**

| Call | Notes |
|---|---|
| `GET domain-join/match` | `data.match` or `null`. Not called on the add-project path. A failure counts as no match |
| `POST domain-join/join` | `{ projectUid, source: 'web' }`. Its own envelope, code `domain_join_accepted` |
| `POST users/onboarding` | `{ projectName, devMode, forestCloud, organizationName, role, primaryGoal, requestedDemo, skip }`. `devMode` is the trial plan, `forestCloud` the platform plan |
| `POST projects` | `{ projectName, projectType, description, workspaceUid?, target?, projectWebsite?, location? }`. `target` is a string (the DTO says `@IsString`). `workspaceUid` is the workspace whose `type` matches `?type=` |

**Logic and state**

- On screen one only "not empty" is checked: `validateProjectName` in
  `screenOne.tsx` is never called, so any character passes.
- An existing user (`primaryProjectUid` set) and the add-project path skip the
  survey for every plan.
- `/create-project` validates on blur: name 3 to 100 characters, target a
  whole number from 0, website `http(s)://...`, description up to 2000.

**Scenarios**

1. `/` lands on `/onboard` with no `projects` call.
2. Private plan, survey filled, Submit: the exact body, one call, the overview
   of the new project, and no `POST projects` or `POST projects/personal`.
3. Skip with nothing typed: `skip: true`, empty answers.
4. Platform and trial plans skip the survey, with the right flag.
5. A failed onboarding shows "Something went wrong" and keeps the form.
6. Domain join: Join, "Create my own project instead", a refused join, a
   failed match check.
7. Add a project from the switcher: the URL, the prefilled name, and the
   exact `POST projects` body; then by `type=` for each workspace.
8. `/create-project` validation, no `name`, and a refused create.

**Prerequisites:** a `users/me` mock that answers as a new user until
onboarding or a join is sent (**done**, `mockNewUserSession`).

**Status** (Layer 1, `mocked/specs/onboarding.spec.ts`, mocks in
`mocked/mocks/onboarding.ts`, 2026-12-29). 36 tests, five of them
`test.fail()` for known bugs. No Layer 2: every step writes, and it needs an
account that has never onboarded.

| Scenario | Layer 1 (mocked) |
|---|---|
| 1. `/` goes to `/onboard` | **Done**. No `projects` call |
| Extra: "Continue" needs a name and a plan | **Done** |
| 2. Private plan with the survey | **Done**. Exact body, one call, lands on the new overview; no `POST projects` and no `POST projects/personal` (guards the "two projects" fix) |
| 3. Skip with nothing typed | **Done** |
| Bug: Skip after typing still sends the answers, with `skip: false` | **Done** as `test.fail()`, issue #1232 |
| 4. Platform and trial plans | **Done**. No survey, `forestCloud` / `devMode` set |
| 5. A failed onboarding (500, network) | **Done**. Toast, form kept, no reload |
| Extra: a double click sends once | **Done** for "Continue" and for "Update and Continue": the button is disabled while saving, one `POST` |
| Bug: a double click on the survey's "Submit" sends onboarding twice once an answer is typed | **Done** as `test.fail()`, issue #1235 |
| Extra: a refresh | **Done**. On the survey it starts over at the first screen (nothing is stored) and onboarding still completes; on `/create-project` the name and type come back from the URL |
| Bug: "Back" on the survey loses the name and plan | **Done** as `test.fail()`, issue #1233 |
| 6. Domain join | **Done**: Join (one call, lands on the project, no onboarding), "Create my own project instead", a refused join (message shown, buttons usable), a network failure on Join (offer kept, a second Join goes through), no match and a failed match check (first screen, no join sent) |
| 7. Add a project from the switcher | **Done**. Private workspace, exact body, toast, lands on the new overview, no onboarding and no domain check on the way. By URL: `type=platform` and `type=development` send that workspace's uid; no `type` or an unknown one falls back to the selected workspace |
| 8. `/create-project` checks | **Done**: an empty name, `example.com`, a target of `2.5` or `-5` (error shown, button disabled, no `POST`); a target of `0` is accepted and sent; no `name` goes to `/onboard?flow=add-project`; a refused create shows the message and keeps the form; a network failure keeps every field, and a second try creates the project |
| Bug: a name with `&` or `#` is cut on its way to `/create-project` | **Done** as `test.fail()` for each, issue #1234 |

Not covered: a half-typed number such as `12e` in Target Trees (the browser
reports it as empty, so the form drops it with no error; the intended behaviour
is not decided), the map point on `/create-project` (optional, map only), "Back
to Dashboard" (`router.back()`), the dashboard's `DomainJoinBanner`, and the
screen one name rule (dead code, see above).

What writing it taught, for later flows:

- **The standalone layout remounts the page.** It shows the page, then a
  spinner while the bootstrap runs, then a fresh copy of the page. Anything
  typed before the bootstrap answers is lost. The spec waits for the
  bootstrap's last response (`page.waitForResponse`) before it types.
- **A client-side move runs no bootstrap.** The switcher's "Create New
  Project" uses `router.push`, so there is no `projects` call to wait for.
  Only `window.location` moves reload.
- **The dashboard's join banner checks the domain too**, twice in dev under
  StrictMode. To prove the add-project path makes no check, the spec looks at
  the calls made after the click, not at a count.
- **A mock can change its answer after a call.** `users/me` and `projects`
  are functions that look at `api.callsTo('POST', ...)`, so one test covers
  the page before and after onboarding with no fixture change.

---

## F11. Project settings and the API key

**Purpose.** Admins change project details and turn on features such as the
approval board and API access. Partly covered: `auth.spec.ts` lands on
settings, but never saves.

**What you learn.** A large page with tabs in the query string, a save that
sends a cleaned payload, and the API key life cycle.

**User journey**

1. Open "Project settings". Tabs: "General settings", "Location", "Features",
   "Danger zone" (`?tab=general|location|features|danger`).
2. Change the name and target, "Save changes".
3. On Features, turn on "Project API", then "Generate API key", then
   "Revoke".
4. Turn on "Approval board" and save.

**Pages and components:** `settings/page.tsx` (one large file).

**API**

| Call | Notes |
|---|---|
| `GET projects/<uid>`, `GET projects/<uid>/images` | On load |
| `GET projects/<uid>/api-key` | Features tab |
| `PATCH projects/<uid>` | Save; also `{ apiEnabled }` from the switch, and `{ originalGeometry }` from Location |
| `POST projects/<uid>/api-key` | Generate or regenerate; reads `data.apiKey` |
| `DELETE projects/<uid>/api-key` | Revoke |
| `POST users/presign-url`, `PUT /api/upload-image`, `POST projects/<uid>/images` | Add image |
| `DELETE projects/<uid>` | Delete project |

**Logic and state**

- `canEdit`: owner or admin, with special rules on the `platform-projects`
  workspace (read-only unless in review). There is no page gate: a contributor
  sees every field locked.
- The save sends only cleaned, non-empty fields; `country` is cut to 3 upper
  case letters; `target` only if a positive whole number.

**Scenarios**

1. Save general: the `PATCH` body; "Project settings updated successfully!".
2. Save fails with 500: the server's message shows, not success. The plan
   had this as a `test.fail()`; `handleSubmit` now checks the result with
   `assertOk`, so it is a normal test.
3. Generate an API key: the key shows once with a copy button; revoke sends the
   `DELETE`.
4. Contributor by URL: fields locked, Save disabled.
5. Platform project not in review: the read-only notice shows. **Written**
   with the role checks in `mocked/specs/roles/roles-actions.spec.ts`
   ("platform workspace settings", see F12).

**Edge cases**

- Delete project reloads the same URL and lands on "Project not found"
  (#1207, see Bugs).
- A failed API key status read shows "No API key yet" and offers "Generate
  API key", which replaces a live key without the regenerate warning (#1210,
  see Bugs).
- The "Bulk upload" switch is never sent (TODO in the code, keep it).

**Prerequisites:** API key status mocks (none, exists) (**done**); a platform
workspace variant (in `roles-actions.spec.ts`).

**Status** (Layer 1, `mocked/specs/project-settings.spec.ts`, 2026-12-17). 36 tests,
five of them `test.fail()` for known bugs:

- General: a name and target change sends only those two fields, the target
  as a number; a save with no change says "Nothing to save" and sends
  nothing; a save keeps a Country and Purpose the selects do not list
  (`test.fail()`, #1206); a 500 shows the server's message; an empty name, a
  target of 0 or below, or a website without `http` marks the field invalid
  and sends nothing; a decimal target is refused the same way (`test.fail()`,
  #1208).
- Images: adding one (presign, `PUT /api/upload-image`, `POST .../images`)
  shows it in the list. Refused without an image record: an SVG at presign
  (the server answers `{ success: false }` inside a 200), a failed upload to
  storage, a failed record save, and a file over 10MB before any request.
  Deleting one removes it; a failed delete keeps it.
- Location: a Point GeoJSON file and "Update location" sends
  `{ originalGeometry }`; a 500 shows the server's message; a Polygon file is
  refused (the page takes a Point only); "Update location" is disabled until a
  location is chosen (`test.fail()`, #1209).
- Features: turning on the approval board shows its sources and the save
  sends only `{ approvalBoardEnabled: true }`; stored approval sources show on
  load and a change saves only `{ approvalSettings }`; the "Project API" switch sends
  `{ apiEnabled: true }`, "Generate API key" shows the key once with a working
  copy button, and after a reload only the prefix shows; "Revoke" sends the
  `DELETE`, and a new key can be generated after it; a failed generate or
  revoke shows the server's message and changes nothing; turning access off
  and on again sends only `{ apiEnabled }` and keeps the key; "Regenerate"
  needs a confirm, and Cancel sends nothing; a failed key
  status read does not offer "Generate API key" (`test.fail()`, #1210); a
  refused switch turns back off with the server's message.
- Danger zone: Cancel sends nothing; a confirmed delete sends one `DELETE`
  and reloads; after a delete the owner leaves the deleted project
  (`test.fail()`, #1207); a failed delete shows the message and stays.

Scenarios 4 and 5 are in F12 (`roles-page-access.spec.ts`,
`roles-actions.spec.ts`). Not written: the
"Bulk upload" switch (a TODO in the code, so nothing to assert).

---

## F12. What each role can see and do

**Purpose.** Scenario 10 in the strategy doc. Gates differ between client and
server, and within the client from page to page.

**What you learn.** Every gate in one place. Run it last, as a table driven
spec, once the intended rules are agreed.

**Roles.** A project member has one role, `owner`, `admin`, `contributor` or
`observer` (`projectRoleEnum` in `apps/server/src/database/schema/index.ts`),
plus a list of extra permissions: `approve_intervention`, `approve_site`,
`add_site`, `request_species`, `manage_form`. Invites and role changes accept
only `admin`, `contributor` and `observer`, so no one can be made owner that
way. Workspace roles and superadmins are out of scope here (see "Later").

**How the server decides** (the real gate)

- `ProjectPermissionsGuard` reads `@ProjectRoles(...)` and
  `@ProjectPermissions(...)` on the route method. It lets a request through on
  **role or extra permission**, so an extra permission works for any role,
  observer included.
- A workspace owner or admin with no `project_member` row gets a made up
  `admin` membership. `GET /projects` lists only real rows, so the web has no
  role for that person.
- A refusal is HTTP 403 with "You need one of these roles: ... or a matching
  extra permission". A suspended project refuses every write with code
  `project_read_only`. On the approval board an admin cannot decide their own
  submission (`review_own_submission`); the owner can.
- Routes on the approval board with no role decorator check in the service:
  reading a thread needs any membership, a field worker comment needs
  contributor or higher (`AuthzService` in `apps/server/src/auth/authz.service.ts`).

**How the web decides.** Every gate reads `selectedProject.userRole`. Some use
`isProjectAdmin` / `canWriteToProject` from `src/lib/projectAccess.ts`, the
rest compare strings by hand. **The web never reads extra permissions.** A
refused call does not throw (see "Facts"), so each page shows its own toast,
inline error or empty list.

**Server rules, by route** (yes / no; **P** = also allowed with that extra
permission)

| Action | Route | Owner | Admin | Contributor | Observer |
|---|---|---|---|---|---|
| List sites, site map | `GET /projects/:id/sites` | yes | yes | yes | **no** |
| Create site | `POST /projects/:id/sites` | yes | yes | P `add_site` | P `add_site` |
| Edit site, site access | `PUT .../sites/:uid`, `.../access/*` | yes | yes | no | no |
| List interventions, map, detail | `GET /interventions/projects/:id`, `.../map/all`, `.../detail` | yes | yes | yes | **no** |
| Create intervention | `POST /interventions/projects/:id/web*` | yes | yes | yes | no |
| Edit, delete, bulk edit intervention | `PUT`/`DELETE /interventions/...` | yes | yes | no | no |
| Bulk upload | `POST .../bulk`, `.../custom-bulk` | yes | yes | **no** | no |
| Tree read / tree edit and remeasure | `/interventions/trees/...` | yes / yes | yes / yes | yes / yes | yes / no |
| Species list | `GET /project-species/:id` | yes | yes | yes | yes |
| Species add, edit, delete | `POST`/`PUT`/`DELETE /project-species/...` | yes | yes | no | no |
| Assign unknown species | `POST .../assign-unknown` | yes | yes | yes | no |
| Forms list / create, edit, delete | `/projects/:id/forms` | yes / yes | yes / yes | yes / P `manage_form` | yes / P `manage_form` |
| Monitoring plots read / write, edit, delete | `/monitoring-plots/...` | yes / yes | yes / yes | yes / yes | yes / no |
| Team list, invites, roles, remove | `.../allmembers`, `.../invites`, `.../members/:id` | yes | yes | no | **no** |
| Approval queue and decisions | `/approval-board/projects/:id/...` | yes | yes | P `approve_*` | **no** (P `approve_*`) |
| Overview KPIs / recent additions | `/analytics/project-kpis`, `/recent-additions` | yes / yes | yes / yes | yes / no | **no** / no |
| Leaderboard | `GET /analytics/:id/leaderboard` | yes | yes | yes | **no** |
| Data Explorer, settings, API key, devices, activity log | various | yes | yes | no | no |
| Delete project | `DELETE /projects/:id` | yes | no | no | no |

**What the web shows today** (`DashboardSidebar.tsx`, `DashboardTopBar.tsx`
and the pages)

| Item | Owner | Admin | Contributor | Observer |
|---|---|---|---|---|
| Overview, Sites, Species, Interventions, Bulk Upload, Leaderboard (sidebar) | yes | yes | yes | yes |
| Team, Approvals, Forms (sidebar); Bulk Upload (top bar) | yes | yes | no | **yes** |
| Plots, Devices, Data Explorer, Project settings, Activity log (sidebar) | yes | yes | no | no |
| Add Site (top bar on Sites); Data Explorer button and Live activity (Overview) | yes | yes | no | no |
| New Intervention submit | yes | yes | yes | no (button disabled, red notice) |
| Intervention Edit and Delete | yes | yes | no | no |
| Species manage / assign unknown | yes / yes | yes / yes | no / yes | no / no |
| Delete project (Settings, Danger Zone) | yes | no | n/a | n/a |
| Approve and Reject buttons on the board | yes | yes | **yes** (by URL) | **yes** |

Gated URLs, opened directly by a role that may not use them:

| URL | What a contributor or observer gets |
|---|---|
| `/dataexplore` | `ProjectRoleGate`: "You do not have access" and "Go to project overview" |
| `/device-management` | "You cannot open device management" |
| `/activity` | "You cannot open the activity log" |
| `/settings` | **No gate.** The form renders disabled and `GET /projects/:id` is refused. No banner says why, except on platform workspace projects |
| `/monitoring-plots/create` | Contributor can create (the sidebar hides Plots from them); observer is refused on the page |
| `/approvals` | **No gate.** The queue call is refused and a toast shows |
| `/team` | **No page gate.** Invite and link actions toast "You do not have permission"; the member list call is refused |

**Where web and server disagree**

1. **Observer is shown pages the server refuses.** Sites, Interventions,
   Overview KPIs, Team, Approvals and Leaderboard all load data an observer
   gets a 403 for. Only Species, Forms, plots and tree reads work. Open
   decision, tracked in #1199.
2. Team, Approvals, Forms and the top bar's Bulk Upload are hidden with
   `role !== 'contributor'`, not an allow list, so an observer **and any
   unknown or empty role** sees them.
3. Bulk Upload is owner and admin only on the server, but the sidebar shows
   it to every role and the top bar hides it from contributors only, so an
   observer (and an unknown role) gets it there. It is a write, so this is a
   plain web bug and not part of the read question (#1194).
4. Extra permissions work on the server only. A contributor with `add_site`
   may create sites but sees no Add Site; one with `approve_intervention` may
   use the queue but sees no Approvals entry; an observer with `manage_form`
   may edit forms.
5. Monitoring plots: the sidebar shows them to owner and admin, the create
   page allows contributors, and the server lets contributors edit and delete.
6. Settings, Approvals and Team have no page gate (see the URL table).

These agree: intervention edit and delete, species manage, Data Explorer,
Devices, Activity log, New Intervention, and delete project (owner only).

**Scope.** Layer 1 only: UI gates per role, with the API mock answering 403
where the server would. Server guard rules belong in Supertest in
`apps/server` (see "Later, and not E2E"). Superadmin, workspace roles and the
cached role after a change (Layer 2) are out.

**Scenarios:** one table driven `test.describe` per role, built on
`mockSession(api, { projects: [{ ...MAIN_PROJECT, userRole }] })` (or the
`withRole(role)` helper once it exists). For each role, check the sidebar and
top bar items, then open the gated URLs above. Assert today's behaviour only
where it is agreed; mark the rest `test.fixme` with the open question, and
known bugs `test.fail()`.

| Role | Positive | Negative |
|---|---|---|
| Owner | Every sidebar item; Add Site; Delete project in the Danger Zone | none |
| Admin | Same sidebar as owner; Settings save is enabled | No Delete project button |
| Contributor | Overview, Sites, Species, Interventions, Leaderboard; New Intervention submits; assign unknown species | No Team, Approvals, Forms, Plots, Data Explorer, Settings; no Add Site or top bar Bulk Upload; no intervention Edit or Delete; refusal panels on `/dataexplore`, `/device-management`, `/activity` |
| Observer | Species and Forms load; New Intervention shows the disabled submit and notice | No Plots, Data Explorer, Settings; Sites, Interventions, Team, Approvals, Leaderboard and the overview KPIs with 403 mocks (`test.fixme` until #1199 is settled); Bulk Upload in the sidebar and top bar (`test.fail()`, #1194) |
| Unknown or empty role | No admin items | Should not see Team, Approvals, Forms (`test.fail()`, #1196: it does today) |
| Contributor with an extra permission | `test.fixme`: Add Site, Approvals shown | Hidden today though the server allows them |

**Prerequisites:** the role variants from Phase A (**done**). Questions 1
and 2 below (question 4 in the strategy doc) are still open, so the specs
hold today's behaviour and mark the open points as `test.fixme` or
`test.fail()`.

**Status** (Layer 1, `mocked/specs/roles/`, 2026-12-14). Not repeated there,
because other specs cover them: contributor intervention Edit and Delete
(`interventions.spec.ts`), contributor Add Site (`sites.spec.ts`) and the
observer's disabled submit (`new-intervention.spec.ts`).

- Owner and admin: the full sidebar, Data Explorer and Live activity on the
  overview, Add Site, top bar Bulk Upload. Owner: Delete project. Admin:
  Settings editable and saveable, the "only the owner" note instead of
  Delete project.
- Contributor: field entries shown, Team, Approvals, Forms and the admin
  entries hidden; no top bar Bulk Upload, Data Explorer or Live activity; New
  Intervention submit enabled; unknown species can be picked for Assign, no
  Add Species; "Go to project overview" on the Data Explorer refusal.
- Contributor, with the server's 403: Settings shows no Delete project and
  disabled fields and Save, and the refused read leaves the form empty with
  no error message; Approvals shows the server's message as a toast
  (two in dev, where StrictMode loads the board twice, one in a production
  build); Team shows "No members found." and "0 members" with no error
  message, and "Invite User" toasts "You do not have permission" and opens
  nothing. The role alone hides Save, Delete and Invite, so the empty form
  and list are what tie these tests to the 403.
- Observer: Overview, Species and Forms shown, the admin entries hidden;
  species read only (no checkboxes, Assign or Add Species); the forms list
  loads. Today's answer to #1199 is held too: Sites, Interventions, Team,
  Approvals and Leaderboard are in the sidebar, and with the KPIs refused the
  overview stat cards show 0 with no error.
- Contributor and observer: the three refusal panels (`/dataexplore`,
  `/device-management`, `/activity`), with no data call.
- Unknown or empty role (`null` and `"viewer"`): no admin entries, and the
  Data Explorer refusal names the role it saw.
- Platform workspace settings (`roles-actions.spec.ts`, 2026-12-16; F11
  scenario 5): owner and admin get the read-only notice, a disabled form and
  Save while the project is not in review, and an editable form with the "in
  review" notice while it is; an owner gets no Delete project while locked;
  the platform workspace owner can save outside review with no notice; a
  contributor is told only the workspace owner can change settings. The
  workspace is the session's own (`platform-projects` slug, same uid), so the
  project layout never switches workspaces.

`test.fixme` (9) and `test.fail()` (7), each with its reason:

- Question 1: Settings, Approvals and Team have no page gate (3, #1195); an
  observer is offered Sites, Interventions, Team, Approvals and Leaderboard,
  and shown the overview KPIs (6, #1199). Each fixme is the proposed answer,
  and a normal test beside it holds today's, so a change either way goes
  red: the Settings, Approvals and Team 403 tests each check there is no
  refusal panel, and the observer has a sidebar test and an overview test.
- Known bug, **#1194** (`test.fail()`, 5): Bulk Upload in the sidebar for a
  contributor and an observer, and in the top bar for an observer and for an
  unknown or empty role (`canBulkUpload` is `role !== 'contributor'` in
  `DashboardTopBar.tsx`, the same deny list).
- Known bug, **#1196** (`test.fail()`, 2): an unknown or empty role sees
  Team, Approvals and Forms.

Not written yet: extra permissions (question 2; the web reads none, so a test
today could only assert they do nothing) and monitoring plots for a contributor (question 4).

---

## Later, and not E2E

**Later, mocked, lower priority**

| Flow | Why later |
|---|---|
| Species: add from search, request a new species, favourite | Useful, but simple CRUD. `species/page.tsx` |
| Forms builder | Reordering is drag and drop only, and field labels have no `htmlFor`. Test create, add a field, publish. `component/forms/` |
| Workspace admin: settings, members, project status and transfer | Owner and admin of a workspace only. Uses a custom, non-Radix modal and select, so locators need care |
| Superadmin impersonation start and exit | Few users. Exit is half covered by `auth.spec.ts` |
| Profile edit | Small. Note the double-wrapped presign response and `window.alert` |
| Monitoring plot create | Can be done with typed centre and size, no map. Newer feature, check it is in use first |
| Data Explorer export | File is built in the browser; assert the download, not its content |
| Custom format bulk upload | Needs a folder upload (`webkitdirectory`) |

**Not E2E**

| Area | Better as |
|---|---|
| TreeMatch | Server integration tests. Hidden in the sidebar (`showTreeMatch = false`), and writes reach TTC with no undo |
| Device management | Not in the sidebar (commented out); needs telemetry columns first |
| Leaderboard filters | Broken (see Bugs); fix first, then one small test |
| Validation rules, payload builders, CSV parsing | Vitest: `new-intervention/utils/`, `bulkupload` validation, `GeoJSONfileupload` parsing |
| Server guards and permissions | Supertest in `apps/server` |

---

## Bugs these flows are expected to surface

Found while reading the code for this plan. Each one is in addition to the
"Known issues" list in the strategy doc. Confirm each in a browser before
filing it. The usual pattern applies: one `test.fail()` per bug, plus a
normal test for the rest of the page.

| Flow | Bug | Where |
|---|---|---|
| F11 | **Fixed** (`assertOk`), held by `project-settings.spec.ts`. Save and location update showed success on any server error | `settings/page.tsx`, `handleSubmit` and `handleLocationUpdate` |
| F11 | **#1206**, `test.fail()` in `project-settings.spec.ts`. A loaded Country or Purpose that is not in the select's list (anything but the 11 alpha-3 codes and five purposes, so `DE`, `KEN`, `MDG` or `trees`) is emptied on load, and the next save of any field sends `null` for it, clearing the stored value. The other save tests load listed values | `settings/page.tsx`, `SelectField` and `changedFields` |
| F11 | **#1207**, `test.fail()` in `project-settings.spec.ts`. Delete project reloads the deleted project's URL, which shows "Project not found" | `settings/page.tsx`, `handleDeleteProject` |
| F11 | **#1210**, `test.fail()` in `project-settings.spec.ts`. A failed API key status read leaves `status` null, which renders as "No API key yet" with "Generate API key". Generate upserts on the project, so it replaces a live key without the regenerate warning | `settings/page.tsx` `ApiSettings` and `ProjectSettingsModal.tsx`, `loadStatus` |
| F11 | **#1208**, `test.fail()` in `project-settings.spec.ts`. A decimal Target (`2.5`) passes `validateForm` but `prepareDataForApi` drops it, so `changedFields` sends `target: null` for a project that had one. The server clears `target` on null, so a typo wipes the target and the page says saved | `settings/page.tsx`, `validateForm` and `prepareDataForApi` |
| F11 | **#1209**, `test.fail()` in `project-settings.spec.ts`. "Update location" with no location chosen sends `{ originalGeometry: null }`; the server ignores it, but the page reports success and empties the map. The test asserts a disabled button, one of the two fixes the issue allows | `settings/page.tsx`, `LocationSettings` and `handleLocationUpdate` |
| F11 | **#1203.** The web calls a workspace "platform" by its slug only; the server also by `type: 'platform'`. For such a workspace with another slug, owners and admins get an editable form the server refuses. Not in a test yet: `roles-actions.spec.ts` covers the slug case only | `settings/page.tsx`, `sites/page.tsx`, `DashboardSidebar.tsx`; server `isPlatformProject` |
| F8 | Closing an email invite with X shows "Project invite declined successfully" without calling decline. After a failed status call the user sees an error and a "declined" toast | `ProjectInviteModal.tsx`, `handleClose` |
| F8 | A failed decline never stops the spinner | `ProjectInviteModal.tsx` |
| F8 | Deleting an invite link made in the same session sends a timestamp as its id | `team/component/BulkInviteModal.tsx` |
| F8 | Role select, "Remove user" and "Save changes" in the member modal are not gated on owner or admin | `team/component/UserDetailsModal.tsx` |
| F9 | "Start review", "Approve" and "Reject" show for every role; `isAdmin` only hides the internal note checkbox | `approvals/component/ApprovalModal.tsx` |
| F9 | The "Internal note" flag is never sent to the API | `approvals/component/ApprovalBoard.tsx` |
| F6 | Site delete makes no API call; the delete dialog is never opened | `sites/page.tsx` |
| F6 | `maxAreaHa` is declared but never read, so no area limit is enforced | `component/GeoJSONfileupload.tsx` |
| F6 | **Seen in a test** (`sites.spec.ts`, `test.fail()`), #1159. Editing a site sends back the description the list cut to its first two sentences, so saving a name change can overwrite a longer description. A two-sentence one also gains a double space | `sites/page.tsx`, `truncateDescription` and `handleSave` |
| F7 | **#1218**, `test.fail()` in `bulk-upload.spec.ts`. A Multi row with one species sends `treesPlanted: "010"` and a species `count: "10"`, both strings: `parseSpeciesData` keeps the raw CSV value, and the total sums it onto `0`. Two or more species are fine | `bulkupload/component/DataValidation.tsx`, `parseSpeciesData` and `calculatedTreesPlanted` |
| F7 | **#1219**, not in a test yet. Site cards on step 1 are plain `div`s with `onClick`: no role, no `tabIndex`, no keyboard handler, no selected state, so a keyboard or screen reader user cannot pick a site. `bulk-upload.spec.ts` picks a card by its heading inside `[data-slot="card"]` for now. Once fixed, pick by `getByRole('radio', { name })` and assert `aria-checked="true"` | `bulkupload/component/SelectProjectSite.tsx` |
| F7 | **#1213**, two `test.fail()` in `bulk-upload.spec.ts`. The Project row is blank on the summary, success and error screens: the page reads `projectName`, but the store project has `name`. "Go to interventions" opens `/project/undefined/intervention`, because the link is built from `selectedProject.uid`, which the page state (`{ name, id }`) never sets | `bulkupload/component/SelectProjectSite.tsx`, `UploadSuccess.tsx` |
| F7 | **#1216**, `test.fail()` in `bulk-upload.spec.ts`. Plant width is never sent: the template and validation use `AVERAGE PLANT DIAMETER`, but the upload reads `AVERAGE PLANT WIDTH`, so `width` and `metadata.averageWidth` are always empty | `bulkupload/component/UploadSuccess.tsx`, `transformDataForUpload` |
| F7 | **Not a bug.** The plan said a file over 10MB shows an error but still continues. `bulk-upload.spec.ts` shows the error hides the Continue button, so the user cannot go on | `bulkupload/component/InfoSection.tsx` |
| F5 | **Seen in a test** (`interventions.spec.ts`, `test.fail()`), #1166. `?id=` for an intervention on page 1 always shows the first one, in dev and in the production build. Both load effects run on mount; the one with no target sees no selection in its closure and selects row 0 | `intervention/page.tsx`, the two load effects and `fetchInterventionData` |
| F5 | Dead UI: ownership transfer is never opened (and its fetcher URL has a stray `}`), "Update Location" and "Add Image" fake an upload with a timer | `InterventionDetails.tsx`, `api.fetch.ts` |
| F4 | **Seen in a test** (`new-intervention.spec.ts`, `test.fail()`), #1156. `scientificSpeciesUid` is filled with the numeric species id. Harmless today: the server reads only `scientificSpeciesId` from this body | `new-intervention/utils/payloadBuilder.ts` |
| F4 | **Seen in a test** (`new-intervention.spec.ts`, `test.fail()`), #1157. A multi tree accepts a Point GeoJSON file, though the map and the type config are polygon only | `new-intervention/components/LocationSelector.tsx`, `uploadGeometryTypes` |
| F4 | Not filed, by choice. The presign file name is `getMilliseconds()`, so only 1000 names exist. The server builds its own unique name and keeps this one only as metadata, so nothing is overwritten | `new-intervention/InterventionUploadModal.tsx` |
| F12 | **Seen in a test** (`roles/roles-unknown.spec.ts`, `test.fail()`), #1196. Team, Approvals and Forms are hidden with `role !== 'contributor'`, so a member whose role is empty or unknown sees them | `component/sidebar/DashboardSidebar.tsx`, `navGroups` |
| F10 | **Issue #1232**, `test.fail()` in `onboarding.spec.ts`. "Skip" on "Tell us about yourself" sends what was typed, with `skip: false`: Skip and Submit share one handler | `onboard/components/screenTwo.tsx`, `handleSubmit` |
| F10 | **Issue #1233**, `test.fail()` in `onboarding.spec.ts`. "Back" on the survey shows a blank first screen: the page keeps the name and plan, but `ScreenOne` starts from its own empty state each time it mounts | `onboard/components/screenOne.tsx`, `formData` |
| F10 | **Issue #1234**, two `test.fail()` in `onboarding.spec.ts`. The add-project path puts the name in `/create-project?name=...` without encoding it, so `Oak & Ash` arrives as `Oak ` and `Oak #1` also loses `type=` (the project then lands in the selected workspace, not the chosen one) | `onboard/page.tsx`, `handleOnboardingComplete` |
| F10 | **Issue #1235**, `test.fail()` in `onboarding.spec.ts`. A double click on the survey's "Submit" sends `POST users/onboarding` twice once an answer is typed: the button is disabled only with `loading && !hasAnyInput()`. For a brand-new user the server should refuse the second one with a 409 (the owned-project check, or the unique constraint on `workspace_member`). A user who already has a `workspace_member` row but owns no project is not covered by that constraint, and the owned-project check has no lock, so two requests at once could make two projects. Read in the server code, not tested | `onboard/components/screenTwo.tsx`, the Submit button |
| F10 | **Fixed.** Onboarding no longer sends a new user on to `/create-project`, which made a second project with the same name. Held by the private plan test in `onboarding.spec.ts` | `onboard/page.tsx` |
| F1 | Notification action button only closes the modal; the per-item X removes it only on the client | `component/header/NotificationIcon.tsx` |
| F1 | **#1137. Seen in a browser** (Layer 2). The sidebar shows a blank user name, and "U" as the initials when there is no image, for a user with no first or last name: it falls back to `user.name`, but `users/me` sends `displayName`, not `name`. `fullstack/specs/landing.spec.ts` notes it as a "known issue" for now | `component/sidebar/DashboardSidebar.tsx`, `userName` |
| F2 | **Seen in a test** (`project-links.spec.ts`, `test.fail()`), #1143. `?project-invite=` on a project route leaves the project list empty, so the page spins behind the modal | `DashboardClientLayout.tsx`, `initializeApp` |
| F3 | **Seen in a test** (`session-errors.spec.ts`, `test.fail()`), #1151. A 500 from `projects` is never retried. `users/me` already put the user in the store, so when the retry timer resets the state, the effect takes the "already loaded" branch and marks success. The page spins forever and never shows an error | `DashboardClientLayout.tsx`, the bootstrap effect |
| Later | Leaderboard filters and "load more" send no parameters, so every filter shows the same data and "load more" appends duplicates | `leaderboard/page.tsx` |
| Later | Profile save does not check the `PATCH` result, and does not update the store | `(standalone)/profile/page.tsx` |

---

## Questions to settle before some flows

1. **Roles (blocks F12, shapes F9 and F8).** The server refuses observers the
   sites, interventions, KPIs, team, queue and leaderboard calls, while the web
   shows them those pages. Should observers read that data (change the server)
   or not see those pages (change the web)? Tracked in #1199. (Bulk Upload is
   not part of this: it is owner and admin only on the server, so hiding it
   from everyone else is a bug, #1194.) Should non-admins see the approval decision buttons? Should Settings,
   Approvals and Team get a page gate like Data Explorer (#1195)? This is question 4
   in the strategy doc.
   Part of #1195: when the server refuses the page's data, Settings shows an
   empty form and Team an empty member list ("No members found.", "0
   members"), with no message saying why. A refused call does not throw, so
   neither page notices the 403. Should they show a permission message
   instead? A page gate would answer this too, since the data call would not
   be made. Until it is decided, the F12 tests hold today's behaviour (the
   empty form and list), so they will need changing with the fix.
2. **Extra permissions.** All five can be set on the Team page, and the server
   honours them (role **or** permission, for any role), but nothing in the web
   app reads them. Should the web show the actions they grant, or should the
   Team page stop offering them?
3. **Bugs found here.** Fix first, or land the tests as `test.fail()` with
   tickets? Same as question 3 in the strategy doc; one answer for both lists
   would keep the suite consistent.
4. **Monitoring plots and forms.** Are they in use yet? If not, they stay in
   "Later".
