# E2E tests (Playwright): rules for Claude

Read this before you write, change, fix or run any test in this folder, or edit
`apps/web/playwright.config.ts`. Follow the existing setup. Do not invent a new
one.

Background lives in two docs. Read the parts named here, not the whole file:

- [e2e-testing-plan.md](../../../docs/e2e-testing-plan.md): the strategy, the two
  layers, CI, known issues. Start with
  [Test layers](../../../docs/e2e-testing-plan.md#test-layers) and
  [Rules of thumb](../../../docs/e2e-testing-plan.md#rules-of-thumb-for-writing-tests).
- [e2e-user-flows.md](../../../docs/e2e-user-flows.md): what to test per flow
  (F1 to F12). Start with
  [Facts every flow depends on](../../../docs/e2e-user-flows.md#facts-every-flow-depends-on),
  then the flow you are on.

## Stop rules

These hold in every section below. The sections give the detail.

**Never:**

- Point tests at the shared staging database or `dev.treemapper.app`, or send a
  TreeMatch write from a test (it updates TTC, and there is no unmatch).
- Commit, print or paste tokens, `.env.e2e`, `e2e/.auth/`, or Layer 2 traces
  and reports.
- Pass `--trace on` to a Layer 2 run.
- Paste a real API response or real account data into the repo. It is public.
- Edit `.env` files or the safety check (`assertLocalBackend`) to get past it.
- Edit app code under `src/` to make a test pass. Report it instead.
- Run a failed Layer 2 login again. Every failed try counts toward Auth0's
  lockout.
- Hide a bug with `test.fixme()` or `test.skip()`.
- Edit or mutate a shared constant for one test: other tests read it.

**Ask the user first:**

- Changing a fixture (a layer's `test.ts`, `api-mock.ts`, the Auth0 stub) or
  `playwright.config.ts`. These affect every test.
- Setting `allowWrites: true` in Layer 2.
- Adding a `data-testid` to app code.
- Deleting a test, dropping a check or merging tests.
- Weakening or changing an `expect` to make a test pass.
- Marking a bug that has no issue number yet. Do not make one up.

**Stop and tell the user:**

- The Layer 2 login fails, or the safety check (`assertLocalBackend`) stops
  the run.
- A test fails and the cause is not a locator, timing or missing-mock fault in
  the test itself (see [When a test fails](#when-a-test-fails)).
- Coverage shrinks. Say so and update the Status table.

## Two layers: pick one before you start

| | Layer 1: mocked | Layer 2: full stack |
|---|---|---|
| Folder | `mocked/specs/` | `fullstack/specs/` |
| Import `test`, `expect` from | `../test` (`mocked/test.ts`) | `../test` (`fullstack/test.ts`) |
| API | Mocked. Any unmocked call fails the test | Real local server and database |
| Auth | Fake token: `test.use({ loggedIn: true })` | Real Auth0 login in `auth.setup.ts`, saved token |
| In CI | Yes | No. Local only, opt in with `E2E_FULLSTACK=1` |
| Use for | Most tests | A few read-only smoke tests |

Default to Layer 1. The "Fit" column in the testing plan says which layer a
scenario belongs to.

- Never import `test` from `@playwright/test` in a spec. The layer's `test.ts`
  adds its guards to every test without being asked (the API mock, Auth0 stub
  and blocked hosts in Layer 1; the 5xx check and write block in Layer 2; see
  [Test layers](../../../docs/e2e-testing-plan.md#test-layers)).
- Never mix layers. A Layer 2 spec that imports `mocked/test.ts` tests nothing real.

## Reuse before you write

Check these before writing a new helper. Extend them rather than copying.

| File | Gives you |
|---|---|
| `mocked/helpers/envelope.ts` | Success or error reply: `ok()`, `fail()` |
| `mocked/api-mock.ts` | Network drop, HTML error page: `networkError()`, `rawResponse()`. Through the `api` fixture: `api.callsTo(method, path)`, `api.calls` to check calls and bodies |
| `mocked/mocks/session.ts` | Bootstrap calls on every page load: `mockSession(api, { projects })`. Data: `USER`, `MAIN_PROJECT`, `SECOND_PROJECT`, `WORKSPACE` |
| `mocked/mocks/overview.ts`, `project-settings.ts`, `invites.ts` | `mockOverview`, `mockSettingsPage`, `mockInviteStatus`. API key data: `NO_API_KEY`, `EXISTING_API_KEY`, `NEW_API_KEY`, `GENERATED_API_KEY`. Settings data: `LISTED_VALUES_PROJECT` (#1206), `UPLOADED_PROJECT_IMAGE`. Invite data: `PENDING_INVITE`, `EXPIRED_INVITE`, `ACCEPTED_INVITE` |
| `mocked/mocks/team.ts` | The Team page `mockTeamPage`, members `memberRow`, `OWNER_MEMBER`, `CONTRIBUTOR_MEMBER`, pending invites `invitationRow`, the members reply `teamReply`, `TEAM_PATH` |
| `mocked/mocks/interventions.ts` | The new intervention form: `SITES`, `SPECIES`, `mockNewInterventionPage`. The list page: `interventionRow`, `INTERVENTIONS` (`OAK_GROVE`, `HEDGE_ROW`, `LONE_OAK`), `mockInterventionsPage`, `interventionListReply` (filtered, paged), `mockInterventionList` (empty) |
| `mocked/mocks/sites.ts` | Full site rows `PROJECT_SITES`, site members `SITE_OWNER`, `SITE_CONTRIBUTOR`, `siteMembersReply`, the sites page `mockSitesPage`, a square polygon `square` |
| `mocked/mocks/approvals.ts` | The approval board `mockApprovalsPage` (stateful: a decision moves the card, a comment joins the thread), queue rows `queueRow`, one per column `NEW_PLANTING`, `IN_REVIEW_PLANTING`, `APPROVED_PLANTING`, `REJECTED_PLANTING`, sites `siteQueueRow`, `NEW_SITE`, `IN_REVIEW_SITE`, comments `commentRow`, `FIELD_WORKER_COMMENT`, paths `QUEUE_PATH`, `reviewPath`, `adminCommentPath` and the rest |
| `mocked/mocks/species.ts` | The species page `mockSpeciesPage`, a known species `KNOWN_OAK`, an unknown one `UNKNOWN_SHRUB` |
| `mocked/mocks/uploads.ts` | Image upload (presign and `PUT /api/upload-image`): `mockPresign`, `mockPresignRefused`, `mockImageUpload` (pass `{ status }` for a failed upload). Files: `TINY_PNG`, `TINY_SVG`, `oversizedPngFile()` (over 10MB) |
| `mocked/helpers/fake-token.ts`, `auth0-stub.ts` | Fake token and Auth0: `fakeJwt`, `E2E_EMAIL`, the `auth0` fixture |
| `mocked/helpers/top-bar.ts` | A button in the page's top bar, not the sidebar entry of the same name: `topBarButton(page, name)` |
| `mocked/helpers/fake-clock.ts` | Retries and timers: `advanceClockUntilCallCount`, `expectNoAdditionalCalls`, `RETRY_WAIT_WINDOW_MS` |
| `fullstack/test.ts` | Real expected values (Layer 2): `backend.get(path)`, `apiCalls` |

- Shared made-up data (users, projects, sites, interventions) and a page's
  default mocks go in `mocked/mocks/<area>.ts`, not inline in a spec. The flow
  plan lists what each flow still needs
  ([Shared prerequisites](../../../docs/e2e-user-flows.md#shared-prerequisites)).
- When you add a shared export, add it to this table and mark it done in
  Shared prerequisites.
- A value only one test needs stays in that test, as a copy of the shared data:
  `api.get('users/me', ok({ ...USER, impersonated: true }))`.
- A helper only one spec uses goes at the top of that spec. Move it to
  `mocked/helpers/` when a second spec needs it.
- Data is small and made up. GeoJSON coordinates are `[lng, lat]`. Pass small
  made-up shapes as a buffer to `setInputFiles({ name, mimeType, buffer })`.

## Naming

Follow the names already in the folder. Do not rename existing files, tests
or helpers to fit this list.

- **Files**: kebab-case. Specs are one per area, `<area>.spec.ts`, as listed in
  [Priority and order](../../../docs/e2e-user-flows.md#priority-and-order). A
  Layer 2 spec for the same area keeps the same name
  (`mocked/specs/project-links.spec.ts`, `fullstack/specs/project-links.spec.ts`).
  The area's data and mocks go in `mocked/mocks/<area>.ts`. Helper files are
  kebab-case too (`fake-clock.ts`, `api-mock.ts`).
- **Top-level describe**:
  - A spec for a flow: `F<n>. <flow title from the plan>`, for example
    `'F5. Find and manage interventions'`. A spec may split a flow into
    several, each starting with `F<n>. ` (`'F2. Old /dashboard links'`).
  - A spec that covers no F flow uses plain area describes, in lower case
    (`auth.spec.ts`: `'no session'`, `'silent login'`).
  - A Layer 2 spec with one or two tests needs no describe
    (`fullstack/specs/landing.spec.ts`).
- **Nested describe**: a short phrase for the part of the page or the task, in
  lower case: `'filters and search'`, `'bulk edits'`. `sites.spec.ts` and
  `session-errors.spec.ts` use sentence case (`'Edit site'`); leave those as
  they are.
- **Test titles**: one plain sentence: who does what, and what happens.
  Present tense. No "should", no "test that", no "works".
  - Two styles are in use: subject first (`'an owner edits the description
    inline'`) or verb first, with the describe as the subject (`'rejects a
    GeoJSON Point file and disables site creation'`). Either is fine. Use the
    one the file already uses; a new file picks one and keeps it.
  - Use the words on screen (`'"Try Again" saves it once more'`). Name a
    request only when the request is what is checked (`'searching by HID
    sends one debounced request'`).
  - In a loop, put the changing value in the title so each title is unique:
    `` `a ${status} shows the server's message` ``.
  - A `test.fail()` test is titled with the intended behaviour. The issue
    number goes in the `test.fail` reason (format in
    [Known bugs](#known-bugs-and-testfail)), not in the title.
- **Annotations**: the type is a lower-case phrase (`known issue`, `auth`).
- **Constants**: SCREAMING_SNAKE_CASE at module level.
  - Name made-up records for what they are (`OAK_GROVE`, `NORTH_SITE`,
    `SITE_CONTRIBUTOR`), never by number. Lists are plural (`INTERVENTIONS`).
  - Browser routes end in `_PAGE` (`LIST_PAGE`). API paths for `api.get` and
    `api.callsTo` end in `_PATH` and leave out `/api/server/` (`SAVE_PATH`).
    A path built from an argument is camelCase (`sitePath(uid)`).
  - A duration ends in its unit (`RETRY_WAIT_WINDOW_MS`).
- **Fake values** carry `e2e` so no one takes them for real data: uids like
  `site_e2e_north`, names like `'E2E North Plot'`, `E2E_EMAIL`.
- **Helpers**: the name says what kind of helper it is.

  | Name | Does | Example |
  |---|---|---|
  | `mock<Page>Page(api)` | Mocks every call a page makes on load | `mockSitesPage` |
  | `mock<Thing>(api)` | Mocks one call or a small group | `mockSession`, `mockPresign` |
  | `<thing>Row(...)` | Builds one record | `interventionRow` |
  | `<thing>Reply(...)` | Builds a reply body | `interventionListReply` |
  | `<thing>File(...)` | Builds a file for `setInputFiles` | `geojsonFile` |
  | Verb first | Does a user step | `openForm`, `pickSpecies`, `selectForBulk` |
  | `expect<Thing>` | Asserts | `expectNoAdditionalCalls` |

- **Locators**: a getter `(page: Page) => ...` named after the element and
  ending in its role: `submitButton`, `heightInput`, `errorHeading`.
- **Variables in a test**: a list from `api.callsTo` is the plural of the
  action (`saves`, `uploads`). One call taken from it is singular
  (`const [save]`). A count taken before an action ends in `Before`
  (`loadsBefore`).

## Writing a test

### Before you change an existing test

Read the whole spec file, its comments, and the flow's section in the flow
plan. The comments say why a check exists: a guard test, a known bug, a wait
that looks odd.

### API mocks (Layer 1)

- Every page load needs `mockSession(api)` first.
- Always use `ok()` and `fail()`, even for a `POST` that answers 201: the app
  reads `body.statusCode`, not the HTTP status.
- Copy the shape the page reads, not what looks tidy. Check the server
  controller, not only the web type: the web types are wrong in places (see
  [Facts every flow depends on](../../../docs/e2e-user-flows.md#facts-every-flow-depends-on)
  and [Keeping mocks honest](../../../docs/e2e-testing-plan.md#keeping-mocks-honest)).
- The newest handler wins, so a test can override a default.
- `PUT /api/upload-image` is not under `/api/server`, so the API mock misses
  it. In any test that uploads, route it with `mockImageUpload`.

### Layer 2 data

- Never hardcode account data. Read it with `backend.get()`.
- If the account lacks the data a test needs, `test.skip()` with a reason.
  This is the only use of `test.skip()`.
- The write block covers the page only, not `backend.request`. Send only GETs
  through `backend` (`backend.get()`).

### Auth (Layer 1)

Never set `localStorage` or tokens by hand. Use `loggedIn`.

### Selectors

- Use this order: `getByRole`, then `getByLabel`, then `getByPlaceholder` or
  visible text, then a CSS attribute (`name`, `type`). When you fall back, add
  a comment saying why (for example, "the label has no `htmlFor`"). Scope with
  `[data-slot="sidebar"]`, `[data-slot="card"]` where the page has them.
- Avoid `.first()`, `.last()` and `.nth()` unless a comment says why. A
  locator through nested divs (`locator('div', { has: ... })`) already counts
  each inner element once.
- Never use `force: true`. If the element is covered (an `sr-only` input under
  a card), click what the user clicks, then assert the input's state.
- Add a `data-testid` to app code only if those fail (ask first).
- Never assert on the map canvas. Check the controls and panels around it.

### Assertions

- Use web-first assertions (`await expect(locator).toBeVisible()`) and
  `expect.poll()` for call counts.
- A widget that shows 0 or empty also passes when its request failed. Check the
  request too (`api.callsTo`, or the response `statusCode` in Layer 2).
- After a write succeeds, assert the exact count (`toHaveLength(1)`) before
  reading the body. `const [save] = api.callsTo(...)` hides a duplicate. In a
  retry test, count every call in the chain (presign, upload, save).
- A form without `noValidate` lets the browser block a submit (`step`, `min`,
  `required`) before the app checks anything. Assert `validity` on the input,
  not the app's error list.
- Layer 2: when data can change between reads, build the expected values from
  the response the page got (`page.waitForResponse` set up before `goto`), not
  from a second `backend.get()`. See the KPI check in `landing.spec.ts`.

### Waits and isolation

- Never use `networkidle` (the overview polls every 30s).
- No `waitForTimeout`. The one in `fake-clock.ts` is a reviewed exception, not
  a pattern to copy.
- Never wait for a `console` log. CI's production build removes them.
- With `page.clock`, step the clock (`advanceClockUntilCallCount`), do not jump it.
- Each test sets up its own mocks (`beforeEach` or in the test). No shared
  state between tests, no order dependence: the suite runs fully parallel.

## Known bugs and `test.fail`

Assert the intended behaviour from the flow plan, not what the code happens
to do today. If they differ, it may be a bug:

- Put that check in a test of its own, marked
  `test.fail(true, '#<issue>: <what is wrong>')`, with a comment on the cause
  and "remove this line when it is fixed". `test.fail()` turns any failure
  into a pass, so keep a normal test (the guard) for the rest of the page. See
  #1124 in `auth.spec.ts`. Never remove one of the pair without the other.
- When steps before the bug check are not covered by the guard (another role,
  another path), call `test.fail()` just before the bug check, not at the top.
  A failure above that line then still fails the test. See #1142 in
  `project-links.spec.ts`.
- In Layer 2, when a bug shows only for some account data, add a `known issue`
  annotation in that branch instead (see #1137 in `landing.spec.ts`).
- A `test.fail()` test that now passes ("Expected to fail, but passed"): the
  bug may be fixed. Confirm it, then remove the `test.fail` line and update the
  bug lists in the docs.

## When a test fails

Find out why before changing it. The guards name the cause:

| Failure message | Meaning | Do |
|---|---|---|
| `API calls with no mock` | The page made a call the test does not mock | Mock it if the flow plan lists that call for the page. If not, report it |
| `Auth0 requests the stub does not know` | The app sent Auth0 something new | Report it. The stub is a fixture |
| `API calls to a host other than the app` | An endpoint no longer goes through the app | Report it |
| `API calls that failed on the server` (Layer 2) | A real 5xx | Report it with the call |
| `Writes the page tried to send` (Layer 2) | The page sent a non-GET | Find what sent it. Do not set `allowWrites` to get past it |

- Passes alone but fails in the full run: look for shared state, or dev-server
  timing (use `--workers=1`, or the CI way).
- Any other cause: see [Stop rules](#stop-rules).

## Commands and finishing

Run from `apps/web`:

```bash
yarn test:e2e                               # Layer 1
yarn test:e2e e2e/mocked/specs/<file>       # one file
yarn test:e2e <file> --repeat-each=3        # flake check for a new test
yarn test:e2e --workers=1                   # against a running `npm run dev`
CI=1 E2E_PORT=3100 yarn test:e2e            # the CI way
yarn test:e2e --ui                          # debug (or --headed, --debug)
yarn test:e2e:fullstack                     # Layer 2, setup steps in the testing plan
npx tsc --noEmit -p . | grep '^e2e/'        # type-check tests; empty = clean
```

When you finish:

1. Type-check (last command above). Nothing type-checks e2e code in CI, so run
   it after every change. The app itself has type errors under `src/`; ignore
   those here.
2. Run the spec files you changed. Run new or changed tests with
   `--repeat-each=3`: CI retries a failing test twice, so a flaky test stays
   green there.
3. Before you call a change ready to push, run Layer 1 the CI way.
4. Report what you ran and the result. Name any layer you did not run. Count
   `test.fail()` tests as expected failures, not passes.
5. Update the flow's **Status** table in `e2e-user-flows.md`.

## Keeping this file current

This file holds rules. The why, new lessons and new bugs go in the two docs,
not here. When a rule changes, change it in one place: a Stop rule is stated
once above, and the sections only add detail.
