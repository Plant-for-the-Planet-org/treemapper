# E2E tests (Playwright): rules for Claude

Read this before you write, change or fix any test in this folder. Follow the
existing setup. Do not invent a new one.

Background lives in two docs. Read the parts named here, not the whole file:

- [e2e-testing-plan.md](../../../docs/e2e-testing-plan.md): the strategy, the two
  layers, CI, known issues. Start with "Test layers" and "Rules of thumb".
- [e2e-user-flows.md](../../../docs/e2e-user-flows.md): what to test per flow
  (F1 to F12). Start with "Facts every flow depends on", then the flow you are on.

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

## Fixtures and imports

- Never import `test` from `@playwright/test` in a spec. The layer's `test.ts`
  adds guards to every test without being asked: blocked hosts, the API mock and
  the Auth0 stub (Layer 1), or the 5xx check and the write block (Layer 2).
- Never mix layers. A Layer 2 spec that imports `mocked/test.ts` tests nothing real.
- Do not change a fixture to make one test pass. Fixture changes affect every
  test, so ask first.

## Reuse before you write

Check these before writing a new helper. Extend them rather than copying.

| Need | Use |
|---|---|
| Success or error reply | `ok()`, `fail()` in `mocked/helpers/envelope.ts` |
| Network drop, HTML error page | `networkError()`, `rawResponse()` in `mocked/api-mock.ts` |
| Bootstrap calls on every page load | `mockSession(api, { projects })` in `mocked/mocks/session.ts` |
| User, projects, workspace data | `USER`, `MAIN_PROJECT`, `SECOND_PROJECT`, `WORKSPACE` (same file) |
| Overview, settings, invite mocks | `mockOverview`, `mockSettingsPage`, `mockInviteStatus` in `mocked/mocks/` |
| Sites, species, the new intervention form, an empty interventions list | `SITES`, `SPECIES`, `mockNewInterventionPage`, `mockInterventionList` in `mocked/mocks/interventions.ts` |
| Intervention rows, the interventions list page, a filtered and paged list reply | `interventionRow`, `INTERVENTIONS` (`OAK_GROVE`, `HEDGE_ROW`, `LONE_OAK`), `mockInterventionsPage`, `interventionListReply` in `mocked/mocks/interventions.ts` |
| Full site rows, site members, the sites list page, a square polygon | `PROJECT_SITES`, `SITE_OWNER`, `SITE_CONTRIBUTOR`, `siteMembersReply`, `mockSitesPage`, `square` in `mocked/mocks/sites.ts` |
| Image upload (presign and `PUT /api/upload-image`), a tiny PNG | `mockPresign`, `mockImageUpload`, `TINY_PNG` in `mocked/mocks/uploads.ts` |
| Check calls and bodies | `api.callsTo(method, path)`, `api.calls` |
| Fake token, Auth0 | `fakeJwt`, `E2E_EMAIL`, the `auth0` fixture |
| Retries and timers | `mocked/helpers/fake-clock.ts` |
| Real expected values (Layer 2) | `backend.get(path)`, `apiCalls` |

- Shared made-up data (users, projects, sites, interventions) and a page's
  default mocks go in `mocked/mocks/<area>.ts`, not inline in a spec. The flow
  plan lists what each flow still needs ("Shared prerequisites").
- A value only one test needs stays in that test, as a copy of the shared data:
  `api.get('users/me', ok({ ...USER, impersonated: true }))`. Never edit or
  mutate a shared constant for one test: other tests read it.
- A helper only one spec uses goes at the top of that spec. Move it to
  `mocked/helpers/` when a second spec needs it.

## Naming

Follow the names already in the folder. Do not rename existing files, tests
or helpers to fit this list.

- **Spec files**: one per area, kebab-case, `<area>.spec.ts`, as listed in
  "Priority and order" of the flow plan. A Layer 2 spec for the same area
  keeps the same name (`mocked/specs/project-links.spec.ts`,
  `fullstack/specs/project-links.spec.ts`). The area's data and mocks go in
  `mocked/mocks/<area>.ts`.
- **Top-level describe**: `F<n>. <flow title from the plan>`, for example
  `'F5. Find and manage interventions'`. A spec may split a flow into several,
  each starting with `F<n>. ` (`'F2. Old /dashboard links'`).
- **Nested describe**: a short phrase for the part of the page or the task,
  in sentence case: `'Edit site'`, `'Manage site access'`. Some older files
  use lower case (`'bulk edits'`); leave those as they are.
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
    number goes in the `test.fail` reason, not in the title.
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

## API mocks (Layer 1)

- Every page load needs `mockSession(api)` first.
- The app reads `body.statusCode`, not the HTTP status. Always use `ok()` and
  `fail()`, even for a `POST` that answers 201.
- Copy the shape the page reads. Some fetchers wrap `data` one level deeper.
  Check the server controller, not only the web type: the web types are wrong
  in places (see "Keeping mocks honest" in the testing plan).
- The newest handler wins, so a test can override a default.
- `PUT /api/upload-image` is not under `/api/server`, so the mock misses it.
  Route it in any test that uploads.
- Data is small and made up. Never paste a real API response: the repo is public.

## Auth and test data

- Layer 1: never set `localStorage` or tokens by hand. Use `loggedIn`.
- Layer 2: never hardcode account data. Read it with `backend.get()`. Never set
  `allowWrites: true` unless the user agreed. If the account lacks the data a
  test needs, `test.skip()` with a reason.
- Layer 2: the write block covers the page only, not `backend.request`. Send
  only GETs through `backend` (`backend.get()`).
- Layer 2: if the login fails, do not run it again. Every failed try counts
  toward Auth0's lockout. Tell the user.
- Layer 2: if the safety check (`assertLocalBackend`) stops the run, tell the
  user. Never edit `.env` files or the check to get past it.
- Never point tests at the shared staging database or `dev.treemapper.app`, and
  never send a TreeMatch write from a test (it updates TTC, and there is no
  unmatch).
- Never commit, print or paste tokens, `.env.e2e`, `e2e/.auth/`, or Layer 2
  traces and reports. Never pass `--trace on` to a Layer 2 run.

## Selectors

- Use this order: `getByRole`, then `getByLabel`, then `getByPlaceholder` or
  visible text, then a CSS attribute (`name`, `type`). When you fall back, add
  a comment saying why (for example, "the label has no `htmlFor`"). Scope with
  `[data-slot="sidebar"]`, `[data-slot="card"]` where the page has them.
- Avoid `.first()`, `.last()` and `.nth()` unless a comment says why. A
  locator through nested divs (`locator('div', { has: ... })`) already counts
  each inner element once.
- Never use `force: true`. If the element is covered (an `sr-only` input under
  a card), click what the user clicks, then assert the input's state.
- Add a `data-testid` to app code only if those fail, and ask first.
- Never assert on the map canvas. Check the controls and panels around it.

## Assertions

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
- GeoJSON coordinates are `[lng, lat]`. Use small made-up shapes, passed as a
  buffer to `setInputFiles({ name, mimeType, buffer })`.
- Layer 2: when data can change between reads, build the expected values from
  the response the page got (`page.waitForResponse` set up before `goto`), not
  from a second `backend.get()`. See the KPI check in `landing.spec.ts`.
- Assert the intended behaviour from the flow plan, not what the code happens
  to do today. If they differ, it may be a bug: see below.

## Waits

- Never use `networkidle` (the overview polls every 30s).
- No `waitForTimeout`. The one in `fake-clock.ts` is a reviewed exception, not
  a pattern to copy.
- Never wait for a `console` log. CI's production build removes them.
- With `page.clock`, step the clock (`advanceClockUntilCallCount`), do not jump it.

## Test isolation

- Each test sets up its own mocks (`beforeEach` or in the test). No shared
  state between tests, no order dependence: the suite runs fully parallel.
- Put a test in the area's spec file. File, describe and title names are in
  "Naming" above.

## Changing an existing test

- Before you change a test, read the whole spec file, its comments, and the
  flow's section in the flow plan. The comments say why a check exists: a guard
  test, a known bug, a wait that looks odd.
- Keep coverage. Do not delete a test, drop a check or merge tests without
  asking. If coverage does shrink, say so and update the Status table.
- Never weaken or change an `expect` to make a test pass without asking.
- Never edit app code under `src/` to make a test pass. Report it instead.

## Known bugs and failing tests

- A test that shows a real bug: put that check in a test of its own, marked
  `test.fail(true, '#<issue>: <what is wrong>')`, with a comment on the cause
  and "remove this line when it is fixed". `test.fail()` turns any failure
  into a pass, so keep a normal test (the guard) for the rest of the page. See
  #1124 in `auth.spec.ts`. Never remove one of the pair without the other.
- When steps before the bug check are not covered by the guard (another role,
  another path), call `test.fail()` just before the bug check, not at the top.
  A failure above that line then still fails the test. See #1167 in
  `interventions.spec.ts`.
- No issue number yet: ask the user. Do not make one up.
- Never use `test.fixme()` or `test.skip()` to hide a bug. In Layer 2, when a
  bug shows only for some account data, add a `known issue` annotation in that
  branch instead (see #1137 in `landing.spec.ts`).
- A `test.fail()` test that now passes ("Expected to fail, but passed"): the
  bug may be fixed. Confirm it, then remove the `test.fail` line and update the
  bug lists in the docs.
- When a test fails, find out why before changing it. The guards name the
  cause:

  | Failure message | Meaning | Do |
  |---|---|---|
  | `API calls with no mock` | The page made a call the test does not mock | Mock it if the flow plan lists that call for the page. If not, report it |
  | `Auth0 requests the stub does not know` | The app sent Auth0 something new | Report it. The stub is a fixture |
  | `API calls to a host other than the app` | An endpoint no longer goes through the app | Report it |
  | `API calls that failed on the server` (Layer 2) | A real 5xx | Report it with the call |
  | `Writes the page tried to send` (Layer 2) | The page sent a non-GET | Find what sent it. Do not set `allowWrites` to get past it |

- Passes alone but fails in the full run: look for shared state, or dev-server
  timing (use `--workers=1`, or the CI way).
- Stop and ask the user if the cause is not a locator, timing or missing-mock
  fault in the test itself.

## Commands (run from `apps/web`)

```bash
yarn test:e2e                               # Layer 1
yarn test:e2e e2e/mocked/specs/<file>       # one file
yarn test:e2e <file> --repeat-each=3        # flake check for a new test
yarn test:e2e --workers=1                   # against a running `npm run dev`
CI=1 E2E_PORT=3100 yarn test:e2e            # the CI way; run before a push
yarn test:e2e --ui                          # debug (or --headed, --debug)
yarn test:e2e:fullstack                     # Layer 2, setup steps in the testing plan
npx tsc --noEmit -p . | grep '^e2e/'        # type-check tests; empty = clean
```

Nothing type-checks e2e code in CI, so run the last one after every change.
The app itself has type errors under `src/`; ignore those here.

## When you finish

1. Type-check (last command above).
2. Run the spec files you changed. Run new or changed tests with
   `--repeat-each=3`: CI retries a failing test twice, so a flaky test stays
   green there.
3. Before you call a change ready to push, run Layer 1 the CI way.
4. Report what you ran and the result. Name any layer you did not run. Count
   `test.fail()` tests as expected failures, not passes.
5. Update the flow's **Status** table in `e2e-user-flows.md`. Add a new lesson
   or bug to the docs, not to this file.
