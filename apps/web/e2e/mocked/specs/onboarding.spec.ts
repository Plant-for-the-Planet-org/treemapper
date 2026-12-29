import type { Page } from '@playwright/test'
import type { MockReply } from '../api-mock'

import { networkError } from '../api-mock'
import { fail, ok } from '../helpers/envelope'
import {
  CREATE_PROJECT_PATH,
  CREATED_PROJECT,
  DEV_WORKSPACE,
  DOMAIN_JOINED,
  DOMAIN_JOIN_PATH,
  DOMAIN_MATCH,
  DOMAIN_MATCH_PATH,
  DOMAIN_PROJECT,
  ONBOARDED_PROJECT,
  ONBOARDING_PATH,
  PLATFORM_WORKSPACE,
  mockAddProject,
  mockNewUserSession,
} from '../mocks/onboarding'
import { MAIN_PROJECT, WORKSPACE } from '../mocks/session'
import { API_PREFIX } from '../../shared/constants'
import { expect, test } from '../test'

// F10 in docs/e2e-user-flows.md: a new user onboards from `/` (or joins a
// project by email domain), and an existing user adds a project through
// `/onboard?flow=add-project` and `/create-project`.

test.use({ loggedIn: true })

const ONBOARD_PAGE = '/onboard'
const ADD_PROJECT_PAGE = '/onboard?flow=add-project'
const createProjectPage = (name: string, type?: string) =>
  `/create-project?name=${encodeURIComponent(name)}${type ? `&type=${type}` : ''}`
const overviewPage = (uid: string) => `/project/${uid}/overview`

const PROJECT_NAME = 'E2E Field Project'
// What `fillProjectDetails` types on /create-project.
const PROJECT_DETAILS = {
  target: '250',
  website: 'https://e2e.example',
  description: 'Made up for E2E.',
}

// The plan cards' headings. Only the private plan leads to the survey.
const PRIVATE_PLAN = 'Personal/Organization Use'
const PLATFORM_PLAN = 'Plant-for-the-Planet Platform'
const TRIAL_PLAN = 'Trying It Out'

const firstScreenHeading = (page: Page) =>
  page.getByRole('heading', { name: 'Get started with TreeMapper' })
const surveyHeading = (page: Page) =>
  page.getByRole('heading', { name: 'Tell us about yourself' })
const joinOfferHeading = (page: Page) =>
  page.getByRole('heading', { name: 'Your team is already here' })
const addProjectHeading = (page: Page) =>
  page.getByRole('heading', { name: 'Create Project' })
const overviewHeading = (page: Page) =>
  page.getByRole('heading', { name: 'Trees Planted' })

const nameInput = (page: Page) => page.getByLabel('Project Name')
const continueButton = (page: Page) =>
  page.getByRole('button', { name: 'Continue' })
const createButton = (page: Page) =>
  page.getByRole('button', { name: 'Update and Continue' })
// The survey's two selects have a label with `htmlFor`, but the trigger has no
// id, so they are found by their placeholder text.
const surveySelect = (page: Page, placeholder: string) =>
  page.getByRole('combobox').filter({ hasText: placeholder })

// The plan cards are plain cards with an `onClick`, no role and no input, so
// they are clicked by their heading.
async function pickPlan(page: Page, title: string) {
  await page.getByRole('heading', { name: title, exact: true }).click()
}

async function fillFirstScreen(page: Page, plan: string, name = PROJECT_NAME) {
  await nameInput(page).fill(name)
  await pickPlan(page, plan)
}

// From the first screen to the survey, which only a new user sees.
async function openSurvey(page: Page) {
  await fillFirstScreen(page, PRIVATE_PLAN)
  await continueButton(page).click()
  await expect(surveyHeading(page)).toBeVisible()
}

async function fillProjectDetails(page: Page) {
  // The radio is `sr-only` inside its card, so the card is clicked.
  await page.getByText('Restoration', { exact: true }).click()
  await expect(page.getByRole('radio', { name: /^Restoration/ })).toBeChecked()
  await page.getByLabel('Target Trees').fill(PROJECT_DETAILS.target)
  await page.getByLabel('Website').fill(PROJECT_DETAILS.website)
  await page.getByLabel('Project Description').fill(PROJECT_DETAILS.description)
}

// The layout shows the page, then a spinner while the bootstrap runs, then the
// page again, mounted fresh. Anything typed before the bootstrap answers is
// lost, so wait for its last call before touching the form. Call this before
// the navigation and await it after, or a fast response is missed.
//
// The status is checked after the wait, not in the filter: a filter that skips
// a failed response only times out, with no word on why. The check is needed,
// because the add-project screen shows even when `projects` fails.
async function waitForGet(page: Page, path: string) {
  const response = await page.waitForResponse(
    response =>
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname === `${API_PREFIX}${path}`,
  )
  expect(response.ok(), `GET ${path} answered ${response.status()}`).toBe(true)
}

// Holds a reply back until `release()`, so the page stays in its saving state
// for as long as the test needs.
function heldReply(body: object) {
  let release!: () => void
  const released = new Promise<void>(resolve => {
    release = resolve
  })
  const reply: MockReply = async () => {
    await released
    return body
  }
  return { reply, release }
}

async function openOnboarding(page: Page) {
  const loaded = waitForGet(page, 'users/me')
  await page.goto('/')
  await page.waitForURL(`**${ONBOARD_PAGE}`)
  await loaded
  await expect(firstScreenHeading(page)).toBeVisible()
}

async function openAddProject(page: Page) {
  const loaded = waitForGet(page, 'projects')
  await page.goto(ADD_PROJECT_PAGE)
  await loaded
  await expect(addProjectHeading(page)).toBeVisible()
}

async function openCreateProject(page: Page, name: string, type?: string) {
  const loaded = waitForGet(page, 'projects')
  await page.goto(createProjectPage(name, type))
  await loaded
  await expect(nameInput(page)).toHaveValue(name)
}

test.describe('F10. A new user onboards', () => {
  test.beforeEach(async ({ page, api }) => {
    mockNewUserSession(api)
    await openOnboarding(page)
  })

  test('a user with no workspace is sent to onboarding without loading projects', async ({
    api,
  }) => {
    expect(api.callsTo('GET', 'projects')).toHaveLength(0)
  })

  test('"Continue" is disabled until a name and a plan are chosen', async ({
    page,
  }) => {
    await expect(continueButton(page)).toBeDisabled()
    await nameInput(page).fill(PROJECT_NAME)
    await expect(continueButton(page)).toBeDisabled()
    await pickPlan(page, PRIVATE_PLAN)
    await expect(continueButton(page)).toBeEnabled()
  })

  test('the private plan sends the survey answers and lands on the new project', async ({
    page,
    api,
  }) => {
    await openSurvey(page)

    await page.getByLabel('Organization Name').fill('E2E Tree Club')
    await surveySelect(page, 'Select your role').click()
    await page.getByRole('option', { name: 'Researcher' }).click()
    await surveySelect(page, 'Select your primary goal').click()
    await page.getByRole('option', { name: 'Reforestation Projects' }).click()
    await page.getByRole('button', { name: 'Submit' }).click()

    await page.waitForURL(`**${overviewPage(ONBOARDED_PROJECT.uid)}`)
    await expect(overviewHeading(page)).toBeVisible()

    const onboardings = api.callsTo('POST', ONBOARDING_PATH)
    expect(onboardings).toHaveLength(1)
    expect(onboardings[0].body).toEqual({
      projectName: PROJECT_NAME,
      devMode: false,
      forestCloud: false,
      organizationName: 'E2E Tree Club',
      role: 'Researcher',
      primaryGoal: 'Reforestation Projects',
      requestedDemo: false,
      skip: false,
    })
    // Onboarding creates the project itself. A second create (the old
    // `/create-project` step) or a personal project would make two.
    expect(api.callsTo('POST', CREATE_PROJECT_PATH)).toHaveLength(0)
    expect(api.callsTo('POST', 'projects/personal')).toHaveLength(0)
  })

  test('"Skip" with nothing typed sends an empty survey', async ({
    page,
    api,
  }) => {
    await openSurvey(page)
    await page.getByRole('button', { name: 'Skip' }).click()

    await page.waitForURL(`**${overviewPage(ONBOARDED_PROJECT.uid)}`)
    const onboardings = api.callsTo('POST', ONBOARDING_PATH)
    expect(onboardings).toHaveLength(1)
    expect(onboardings[0].body).toMatchObject({
      organizationName: '',
      role: '',
      primaryGoal: '',
      skip: true,
    })
  })

  test('"Skip" after typing sends no survey answers', async ({ page, api }) => {
    await openSurvey(page)
    await page.getByLabel('Organization Name').fill('E2E Tree Club')
    await page.getByRole('button', { name: 'Skip' }).click()

    await page.waitForURL(`**${overviewPage(ONBOARDED_PROJECT.uid)}`)
    const onboardings = api.callsTo('POST', ONBOARDING_PATH)
    expect(onboardings).toHaveLength(1)

    // Skip and Submit share one handler in ScreenTwo, so Skip sends what was
    // typed, with `skip: false`. Remove this line when it is fixed.
    test.fail(true, '#1232: "Skip" on the survey still sends the typed answers')
    expect(onboardings[0].body).toMatchObject({
      organizationName: '',
      skip: true,
    })
  })

  for (const { plan, flags } of [
    {
      plan: PLATFORM_PLAN,
      flags: { devMode: false, forestCloud: true },
    },
    { plan: TRIAL_PLAN, flags: { devMode: true, forestCloud: false } },
  ]) {
    test(`"${plan}" skips the survey and onboards at once`, async ({
      page,
      api,
    }) => {
      await fillFirstScreen(page, plan)
      await continueButton(page).click()

      await page.waitForURL(`**${overviewPage(ONBOARDED_PROJECT.uid)}`)
      const onboardings = api.callsTo('POST', ONBOARDING_PATH)
      expect(onboardings).toHaveLength(1)
      expect(onboardings[0].body).toEqual({
        projectName: PROJECT_NAME,
        ...flags,
        organizationName: '',
        role: '',
        primaryGoal: '',
        requestedDemo: false,
        skip: true,
      })
    })
  }

  test('a double click on "Continue" onboards once', async ({ page, api }) => {
    const { reply, release } = heldReply(ok({}))
    api.post(ONBOARDING_PATH, reply)
    await fillFirstScreen(page, TRIAL_PLAN)

    await continueButton(page).dblclick()

    await expect(
      page.getByRole('button', { name: 'Processing' }),
    ).toBeDisabled()
    release()
    await page.waitForURL(`**${overviewPage(ONBOARDED_PROJECT.uid)}`)
    expect(api.callsTo('POST', ONBOARDING_PATH)).toHaveLength(1)
  })

  test('a double click on "Submit" with an answer typed onboards once', async ({
    page,
    api,
  }) => {
    const { reply, release } = heldReply(ok({}))
    api.post(ONBOARDING_PATH, reply)
    await openSurvey(page)
    await page.getByLabel('Organization Name').fill('E2E Tree Club')

    await page.getByRole('button', { name: 'Submit' }).dblclick()
    await expect
      .poll(() => api.callsTo('POST', ONBOARDING_PATH).length)
      .toBeGreaterThan(0)

    // ScreenTwo disables Submit with `loading && !hasAnyInput()`, so once
    // anything is typed it stays clickable while saving, and the second click
    // sends a second request. Checked before the reply: two replies would start
    // two page loads. Remove this line when it is fixed.
    test.fail(true, '#1235: "Submit" on the survey can be sent twice')
    await expect(
      page.getByRole('button', { name: 'Processing' }),
    ).toBeDisabled()
    expect(api.callsTo('POST', ONBOARDING_PATH)).toHaveLength(1)
    release()
    await page.waitForURL(`**${overviewPage(ONBOARDED_PROJECT.uid)}`)
  })

  test('a refresh on the survey starts over, and onboarding still completes', async ({
    page,
    api,
  }) => {
    await openSurvey(page)

    const reloaded = waitForGet(page, 'users/me')
    await page.reload()
    await reloaded

    await expect(firstScreenHeading(page)).toBeVisible()
    expect(new URL(page.url()).pathname).toBe(ONBOARD_PAGE)
    expect(api.callsTo('POST', ONBOARDING_PATH)).toHaveLength(0)

    await fillFirstScreen(page, TRIAL_PLAN)
    await continueButton(page).click()
    await page.waitForURL(`**${overviewPage(ONBOARDED_PROJECT.uid)}`)
    expect(api.callsTo('POST', ONBOARDING_PATH)).toHaveLength(1)
  })

  for (const [label, reply] of [
    ['a 500', fail(500, 'Could not onboard')],
    ['a network failure', networkError()],
  ] as [string, MockReply][]) {
    test(`${label} on onboarding shows an error and keeps the form`, async ({
      page,
      api,
    }) => {
      api.post(ONBOARDING_PATH, reply)
      const userLoadsBefore = api.callsTo('GET', 'users/me').length

      await fillFirstScreen(page, TRIAL_PLAN)
      await continueButton(page).click()

      await expect(page.getByText('Something went wrong')).toBeVisible()
      await expect(continueButton(page)).toBeEnabled()
      await expect(nameInput(page)).toHaveValue(PROJECT_NAME)
      expect(new URL(page.url()).pathname).toBe(ONBOARD_PAGE)
      expect(api.callsTo('POST', ONBOARDING_PATH)).toHaveLength(1)
      // No reload: the bootstrap did not run again.
      expect(api.callsTo('GET', 'users/me')).toHaveLength(userLoadsBefore)
    })
  }

  test('"Back" on the survey keeps the name and plan', async ({ page }) => {
    await openSurvey(page)
    await page.getByRole('button', { name: 'Back' }).click()

    await expect(firstScreenHeading(page)).toBeVisible()

    // The page keeps the name and plan, but ScreenOne starts from its own empty
    // state each time it mounts, so Back shows a blank first screen. Remove
    // this line when it is fixed.
    test.fail(
      true,
      '#1233: "Back" on the survey loses the project name and plan',
    )
    await expect(nameInput(page)).toHaveValue(PROJECT_NAME)
    await expect(continueButton(page)).toBeEnabled()
  })
})

test.describe('F10. A new user joins by email domain', () => {
  const joinButton = (page: Page) =>
    page.getByRole('button', { name: `Join ${DOMAIN_MATCH.projectName}` })
  const skipJoinButton = (page: Page) =>
    page.getByRole('button', { name: 'Create my own project instead' })

  async function openJoinOffer(page: Page) {
    const loaded = waitForGet(page, DOMAIN_MATCH_PATH)
    await page.goto('/')
    await page.waitForURL(`**${ONBOARD_PAGE}`)
    await loaded
    await expect(joinOfferHeading(page)).toBeVisible()
  }

  test('"Join" adds the user to the project and lands on it', async ({
    page,
    api,
  }) => {
    mockNewUserSession(api, { match: DOMAIN_MATCH })
    await openJoinOffer(page)
    await expect(page.getByText(`@${DOMAIN_MATCH.domain}`)).toBeVisible()

    await joinButton(page).click()

    await page.waitForURL(`**${overviewPage(DOMAIN_PROJECT.uid)}`)
    await expect(overviewHeading(page)).toBeVisible()
    const joins = api.callsTo('POST', DOMAIN_JOIN_PATH)
    expect(joins).toHaveLength(1)
    expect(joins[0].body).toEqual({
      projectUid: DOMAIN_PROJECT.uid,
      source: 'web',
    })
    expect(api.callsTo('POST', ONBOARDING_PATH)).toHaveLength(0)
  })

  test('"Create my own project instead" shows the first screen', async ({
    page,
    api,
  }) => {
    mockNewUserSession(api, { match: DOMAIN_MATCH })
    await openJoinOffer(page)

    await skipJoinButton(page).click()

    await expect(firstScreenHeading(page)).toBeVisible()
    expect(api.callsTo('POST', DOMAIN_JOIN_PATH)).toHaveLength(0)
  })

  test("a refused join shows the server's message and keeps the offer", async ({
    page,
    api,
  }) => {
    mockNewUserSession(api, { match: DOMAIN_MATCH })
    api.post(DOMAIN_JOIN_PATH, fail(409, 'This offer is no longer open.'))
    await openJoinOffer(page)

    await joinButton(page).click()

    await expect(page.getByText('This offer is no longer open.')).toBeVisible()
    await expect(joinButton(page)).toBeEnabled()
    await expect(skipJoinButton(page)).toBeEnabled()
    expect(new URL(page.url()).pathname).toBe(ONBOARD_PAGE)
    expect(api.callsTo('POST', DOMAIN_JOIN_PATH)).toHaveLength(1)
  })

  test('a network failure on "Join" keeps the offer, and a second "Join" goes through', async ({
    page,
    api,
  }) => {
    mockNewUserSession(api, { match: DOMAIN_MATCH })
    api.post(DOMAIN_JOIN_PATH, networkError())
    await openJoinOffer(page)
    const userLoadsBefore = api.callsTo('GET', 'users/me').length

    await joinButton(page).click()

    // The message customFetch gives a fetch that never got a response.
    await expect(
      page.getByText('Network error - please check your connection'),
    ).toBeVisible()
    await expect(joinOfferHeading(page)).toBeVisible()
    await expect(joinButton(page)).toBeEnabled()
    await expect(skipJoinButton(page)).toBeEnabled()
    expect(new URL(page.url()).pathname).toBe(ONBOARD_PAGE)
    // No retry on its own, and no reload: the bootstrap did not run again.
    expect(api.callsTo('POST', DOMAIN_JOIN_PATH)).toHaveLength(1)
    expect(api.callsTo('GET', 'users/me')).toHaveLength(userLoadsBefore)

    api.post(DOMAIN_JOIN_PATH, DOMAIN_JOINED)
    await joinButton(page).click()

    await page.waitForURL(`**${overviewPage(DOMAIN_PROJECT.uid)}`)
    await expect(overviewHeading(page)).toBeVisible()
    const joins = api.callsTo('POST', DOMAIN_JOIN_PATH)
    expect(joins).toHaveLength(2)
    expect(joins[1].body).toEqual(joins[0].body)
    expect(api.callsTo('POST', ONBOARDING_PATH)).toHaveLength(0)
  })

  for (const [label, reply] of [
    ['no matching project', ok({ match: null })],
    ['a failed match check', fail(500)],
  ] as [string, MockReply][]) {
    test(`${label} shows the first screen, with no join offer`, async ({
      page,
      api,
    }) => {
      mockNewUserSession(api)
      api.get(DOMAIN_MATCH_PATH, reply)

      // The first screen shows only once the match check has answered.
      await openOnboarding(page)
      await expect(joinOfferHeading(page)).toBeHidden()
      expect(api.callsTo('GET', DOMAIN_MATCH_PATH)).not.toHaveLength(0)
      expect(api.callsTo('POST', DOMAIN_JOIN_PATH)).toHaveLength(0)
    })
  }
})

test.describe('F10. An existing user adds a project', () => {
  test.beforeEach(async ({ api }) => {
    mockAddProject(api)
  })

  test('"Create New Project" in the switcher creates a project and lands on it', async ({
    page,
    api,
  }) => {
    await page.goto(overviewPage(MAIN_PROJECT.uid))
    // The dashboard's join banner makes its own domain check (twice in dev,
    // under StrictMode). Let it land first, so the check below covers only the
    // add-project screens.
    await expect(overviewHeading(page)).toBeVisible()
    await expect
      .poll(() => api.callsTo('GET', DOMAIN_MATCH_PATH).length)
      .toBeGreaterThan(0)
    const switcher = page
      .locator('[data-slot="sidebar"]')
      .getByRole('button', { name: MAIN_PROJECT.name })
    await switcher.click()
    const callsBefore = api.calls.length

    // A client-side move (`/create-project`, then a replace to the add-project
    // screen): the stores are already loaded, so no bootstrap runs.
    await page.getByRole('button', { name: 'Create New Project' }).click()
    await page.waitForURL(`**${ADD_PROJECT_PAGE}`)
    await expect(addProjectHeading(page)).toBeVisible()

    await fillFirstScreen(page, PRIVATE_PLAN)
    const createLoaded = waitForGet(page, 'projects')
    await continueButton(page).click()

    // The private plan skips the survey for an existing user.
    await page.waitForURL('**/create-project?**')
    await createLoaded
    const query = new URL(page.url()).searchParams
    expect(query.get('name')).toBe(PROJECT_NAME)
    expect(query.get('type')).toBe('private')
    await expect(nameInput(page)).toHaveValue(PROJECT_NAME)
    expect(api.callsTo('POST', ONBOARDING_PATH)).toHaveLength(0)
    // The add-project path never offers a domain project.
    expect(
      api.calls
        .slice(callsBefore)
        .filter(call => call.path === DOMAIN_MATCH_PATH),
    ).toHaveLength(0)

    await fillProjectDetails(page)
    // The page reloads 500ms after the toast shows, which removes it. Start
    // looking before the click, or a slow click (`slowMo`) misses it.
    await Promise.all([
      expect(page.getByText('Project created successfully!')).toBeVisible(),
      createButton(page).click(),
    ])
    await page.waitForURL(`**${overviewPage(CREATED_PROJECT.uid)}`)
    await expect(overviewHeading(page)).toBeVisible()

    const creates = api.callsTo('POST', CREATE_PROJECT_PATH)
    expect(creates).toHaveLength(1)
    expect(creates[0].body).toEqual({
      projectName: PROJECT_NAME,
      projectType: 'restoration',
      description: PROJECT_DETAILS.description,
      workspaceUid: WORKSPACE.uid,
      // A string: the server DTO takes `target` as `@IsString`.
      target: PROJECT_DETAILS.target,
      projectWebsite: PROJECT_DETAILS.website,
    })
  })

  for (const workspace of [PLATFORM_WORKSPACE, DEV_WORKSPACE]) {
    test(`"type=${workspace.type}" in the URL creates the project in the ${workspace.type} workspace`, async ({
      page,
      api,
    }) => {
      await openCreateProject(page, PROJECT_NAME, workspace.type)
      await createButton(page).click()

      await page.waitForURL(`**${overviewPage(CREATED_PROJECT.uid)}`)
      const creates = api.callsTo('POST', CREATE_PROJECT_PATH)
      expect(creates).toHaveLength(1)
      expect(creates[0].body).toMatchObject({
        projectName: PROJECT_NAME,
        projectType: 'personal',
        workspaceUid: workspace.uid,
      })
    })
  }

  // The add-project path can lose the type (see the "Oak #1" bug below).
  for (const { label, type } of [
    { label: 'no type', type: undefined },
    { label: 'an unknown type', type: 'e2e-unknown' },
  ]) {
    test(`${label} in the URL creates the project in the selected workspace`, async ({
      page,
      api,
    }) => {
      await openCreateProject(page, PROJECT_NAME, type)
      await createButton(page).click()

      await page.waitForURL(`**${overviewPage(CREATED_PROJECT.uid)}`)
      const creates = api.callsTo('POST', CREATE_PROJECT_PATH)
      expect(creates).toHaveLength(1)
      expect(creates[0].body).toMatchObject({
        projectName: PROJECT_NAME,
        workspaceUid: WORKSPACE.uid,
      })
    })
  }

  test('a double click on "Update and Continue" creates one project', async ({
    page,
    api,
  }) => {
    const { reply, release } = heldReply(ok(CREATED_PROJECT))
    api.post(CREATE_PROJECT_PATH, reply)
    await openCreateProject(page, PROJECT_NAME, 'private')

    await createButton(page).dblclick()

    await expect(page.getByRole('button', { name: 'Updating' })).toBeDisabled()
    release()
    await page.waitForURL(`**${overviewPage(CREATED_PROJECT.uid)}`)
    expect(api.callsTo('POST', CREATE_PROJECT_PATH)).toHaveLength(1)
  })

  test('a refresh on /create-project keeps the name and the type', async ({
    page,
    api,
  }) => {
    await openCreateProject(page, PROJECT_NAME, PLATFORM_WORKSPACE.type)

    const reloaded = waitForGet(page, 'projects')
    await page.reload()
    await reloaded

    await expect(nameInput(page)).toHaveValue(PROJECT_NAME)
    await createButton(page).click()
    await page.waitForURL(`**${overviewPage(CREATED_PROJECT.uid)}`)
    const creates = api.callsTo('POST', CREATE_PROJECT_PATH)
    expect(creates).toHaveLength(1)
    expect(creates[0].body).toMatchObject({
      projectName: PROJECT_NAME,
      workspaceUid: PLATFORM_WORKSPACE.uid,
    })
  })

  test('a target of 0 creates the project with that target', async ({
    page,
    api,
  }) => {
    await openCreateProject(page, PROJECT_NAME, 'private')
    await page.getByLabel('Target Trees').fill('0')
    await createButton(page).click()

    await page.waitForURL(`**${overviewPage(CREATED_PROJECT.uid)}`)
    const creates = api.callsTo('POST', CREATE_PROJECT_PATH)
    expect(creates).toHaveLength(1)
    expect(creates[0].body).toMatchObject({ target: '0' })
  })

  for (const { field, value, error } of [
    { field: 'Project Name', value: '', error: 'Project name is required' },
    {
      field: 'Website',
      value: 'example.com',
      error: 'Please enter a valid URL (e.g., https://example.com)',
    },
    {
      field: 'Target Trees',
      value: '2.5',
      error: 'Target must be a whole number',
    },
    {
      field: 'Target Trees',
      value: '-5',
      error: 'Target cannot be negative',
    },
  ]) {
    test(`${value ? `"${value}"` : 'nothing'} in "${field}" shows "${error}" and blocks the create`, async ({
      page,
      api,
    }) => {
      await openCreateProject(page, PROJECT_NAME, 'private')
      await page.getByLabel(field).fill(value)
      await page.getByLabel(field).blur()

      await expect(page.getByText(error)).toBeVisible()
      await expect(createButton(page)).toBeDisabled()
      expect(api.callsTo('POST', CREATE_PROJECT_PATH)).toHaveLength(0)
    })
  }

  test('/create-project with no name goes back to the add-project screen', async ({
    page,
  }) => {
    await page.goto('/create-project')
    await page.waitForURL(`**${ADD_PROJECT_PAGE}`)
    await expect(addProjectHeading(page)).toBeVisible()
  })

  test("a refused create shows the server's message and keeps the form", async ({
    page,
    api,
  }) => {
    api.post(CREATE_PROJECT_PATH, fail(400, 'A project with this name exists.'))
    await openCreateProject(page, PROJECT_NAME, 'private')

    await createButton(page).click()

    await expect(
      page.getByText('A project with this name exists.'),
    ).toBeVisible()
    await expect(createButton(page)).toBeEnabled()
    await expect(nameInput(page)).toHaveValue(PROJECT_NAME)
    expect(new URL(page.url()).pathname).toBe('/create-project')
    expect(api.callsTo('POST', CREATE_PROJECT_PATH)).toHaveLength(1)
  })

  test('a network failure on the create keeps the form, and a second try creates the project', async ({
    page,
    api,
  }) => {
    api.post(CREATE_PROJECT_PATH, networkError())
    await openCreateProject(page, PROJECT_NAME, 'private')
    await fillProjectDetails(page)
    const formUrl = page.url()
    const userLoadsBefore = api.callsTo('GET', 'users/me').length

    await createButton(page).click()

    // The message customFetch gives a fetch that never got a response.
    await expect(
      page.getByText('Network error - please check your connection'),
    ).toBeVisible()
    await expect(createButton(page)).toBeEnabled()
    await expect(nameInput(page)).toHaveValue(PROJECT_NAME)
    await expect(
      page.getByRole('radio', { name: /^Restoration/ }),
    ).toBeChecked()
    await expect(page.getByLabel('Target Trees')).toHaveValue(
      PROJECT_DETAILS.target,
    )
    await expect(page.getByLabel('Website')).toHaveValue(
      PROJECT_DETAILS.website,
    )
    await expect(page.getByLabel('Project Description')).toHaveValue(
      PROJECT_DETAILS.description,
    )
    expect(page.url()).toBe(formUrl)
    // No retry on its own, and no reload: the bootstrap did not run again.
    expect(api.callsTo('POST', CREATE_PROJECT_PATH)).toHaveLength(1)
    expect(api.callsTo('GET', 'users/me')).toHaveLength(userLoadsBefore)

    api.post(CREATE_PROJECT_PATH, ok(CREATED_PROJECT))
    await createButton(page).click()

    await page.waitForURL(`**${overviewPage(CREATED_PROJECT.uid)}`)
    await expect(overviewHeading(page)).toBeVisible()
    const creates = api.callsTo('POST', CREATE_PROJECT_PATH)
    expect(creates).toHaveLength(2)
    expect(creates[0].body).toMatchObject({
      projectName: PROJECT_NAME,
      projectType: 'restoration',
      target: PROJECT_DETAILS.target,
    })
    expect(creates[1].body).toEqual(creates[0].body)
  })

  for (const name of ['Oak & Ash', 'Oak #1']) {
    test(`the name "${name}" and the plan reach /create-project unchanged`, async ({
      page,
    }) => {
      await openAddProject(page)
      await fillFirstScreen(page, PRIVATE_PLAN, name)
      await continueButton(page).click()
      await page.waitForURL('**/create-project?**')

      // onboard/page.tsx builds `/create-project?name=${name}&type=...` without
      // encoding the name, so `&` splits it and `#` also cuts off the type.
      // Remove this line when it is fixed.
      test.fail(true, '#1234: the add-project name is not URL-encoded')
      const query = new URL(page.url()).searchParams
      expect(query.get('name')).toBe(name)
      expect(query.get('type')).toBe('private')
    })
  }
})
