import type { Page } from '@playwright/test'

import { expect, test } from '../test'
import { fail, ok } from '../helpers/envelope'
import {
  mockInterventionList,
  mockNewInterventionPage,
  SITES,
  SPECIES,
} from '../mocks/interventions'
import { MAIN_PROJECT, mockSession } from '../mocks/session'
import {
  mockImageUpload,
  mockPresign,
  TINY_PNG,
  UPLOAD_URL,
  UPLOADED_FILE_NAME,
} from '../mocks/uploads'

// F4 in docs/e2e-user-flows.md: a field worker records one planted tree on
// `/project/<uid>/new-intervention`. Every location here is typed in, never
// clicked on the map.

test.use({ loggedIn: true })

const FORM_PAGE = `/project/${MAIN_PROJECT.uid}/new-intervention`
const LIST_PAGE = `/project/${MAIN_PROJECT.uid}/intervention`
const SAVE_PATH = `interventions/projects/${MAIN_PROJECT.uid}/web`
const PLAN_PATH = `${SAVE_PATH}/plan`

const OAK = SPECIES[0]

/** Made-up coordinates, in Germany, away from any real project. */
const LAT = '51.123456'
const LNG = '10.654321'

async function openForm(page: Page) {
  await page.goto(FORM_PAGE)
  await expect(
    page.getByRole('heading', { name: 'Create New Intervention' }),
  ).toBeVisible()
  // The project shows once the bootstrap has picked it. Until then the
  // submit has no project and validation would add "Project is required".
  await expect(page.getByText(`Adding intervention to: ${MAIN_PROJECT.name}`)).toBeVisible()
}

async function pickSpecies(page: Page, query: string, name: string) {
  await page.getByPlaceholder('Search for species...').fill(query)
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  await expect(page.getByText('Selected Species:')).toBeVisible()
}

// The coordinate inputs have visible labels ("Latitude:") that are not tied
// to them, so getByLabel cannot find them. Their `name` is the stable handle.
async function setLocation(page: Page, lat: string, lng: string) {
  await page.locator('input[name="latitude"]').fill(lat)
  await page.locator('input[name="longitude"]').fill(lng)
  await page.getByRole('button', { name: 'Set Location' }).click()
  await expect(page.getByText('Location Selected')).toBeVisible()
}

/** The tree measures. The labels are not tied to the inputs either. */
const heightInput = (page: Page) => page.getByPlaceholder('Tree height')
const widthInput = (page: Page) => page.getByPlaceholder('Diameter at breast height')
const tagInput = (page: Page) => page.getByPlaceholder('Enter tree identifier')
const dateInput = (page: Page) => page.locator('input[type="date"]')

async function chooseImage(page: Page) {
  // The only input on the form with a label tied to it (`htmlFor`).
  await page.getByLabel('Choose Image').setInputFiles(TINY_PNG)
  await expect(page.getByText(TINY_PNG.name)).toBeVisible()
}

/** Fills every field a valid single tree needs, with no site. */
async function fillValidSingleTree(page: Page) {
  await pickSpecies(page, 'Quercus r', OAK.scientificName)
  await setLocation(page, LAT, LNG)
  await dateInput(page).fill('2026-11-20')
  await heightInput(page).fill('2.5')
  await widthInput(page).fill('12')
  await chooseImage(page)
}

/** A GeoJSON file to drop on the upload box. Made-up coordinates. */
function geojsonFile(name: string, geometry: object) {
  return {
    name,
    mimeType: 'application/geo+json',
    buffer: Buffer.from(
      JSON.stringify({
        type: 'FeatureCollection',
        features: [{ type: 'Feature', properties: {}, geometry }],
      }),
    ),
  }
}

const POLYGON = {
  type: 'Polygon',
  coordinates: [
    [
      [10.65, 51.12],
      [10.66, 51.12],
      [10.66, 51.13],
      [10.65, 51.13],
      [10.65, 51.12],
    ],
  ],
}

const POINT = { type: 'Point', coordinates: [Number(LNG), Number(LAT)] }

/**
 * The location file input: every file input except the image one. It has no
 * label, so there is no role or label to find it by.
 */
const locationFileInput = (page: Page) =>
  page.locator('input[type="file"]:not(#image-upload)')

const submitButton = (page: Page) =>
  page.getByRole('button', { name: 'Create Intervention' })

/**
 * The items of the "Please fix the following errors:" list under the submit
 * button. The box has no role or name, so it is found by its title. Every div
 * around the title matches too, but Playwright counts each list item once.
 */
const errorSummary = (page: Page) =>
  page
    .locator('div', {
      has: page.getByText('Please fix the following errors:', { exact: true }),
    })
    .getByRole('listitem')

test.describe('F4. Record a single-tree intervention', () => {
  test.beforeEach(async ({ api }) => {
    mockSession(api)
    mockNewInterventionPage(api)
    mockPresign(api)
    api.post(SAVE_PATH, ok({ uid: 'intv_e2e_new' }))
  })

  test('records a tree from the interventions list and goes back to it', async ({
    page,
    api,
    baseURL,
  }) => {
    mockInterventionList(api)
    const uploads = await mockImageUpload(page, baseURL!)

    await page.goto(LIST_PAGE)
    // The empty list has a "New Intervention" button of its own. The flow
    // starts from the top bar's, the one next to "Bulk Upload".
    const topBar = page
      .locator('div')
      .filter({ has: page.getByRole('button', { name: 'Bulk Upload' }) })
      .filter({ has: page.getByRole('button', { name: 'New Intervention' }) })
      .last()
    await topBar.getByRole('button', { name: 'New Intervention' }).click()
    await expect(page).toHaveURL(FORM_PAGE)
    await expect(page.getByText(`Adding intervention to: ${MAIN_PROJECT.name}`)).toBeVisible()

    // Single tree is the default type.
    await expect(page.getByRole('radio', { name: 'Single Tree Registration' })).toBeChecked()

    // The site select is the form's only combobox. Its label is not tied to it.
    await page.getByRole('combobox').selectOption({ label: SITES[0].name })
    await fillValidSingleTree(page)
    await tagInput(page).fill('E2E-001')

    await submitButton(page).click()
    await expect(page.getByRole('heading', { name: 'Upload Successful!' })).toBeVisible()

    // The image goes up first: presign, then the app's own upload route.
    const presigns = api.callsTo('POST', 'users/presign-url')
    expect(presigns).toHaveLength(1)
    const [presign] = presigns
    expect(presign.body).toMatchObject({ fileType: 'image/png', folder: 'tree' })
    expect(uploads).toHaveLength(1)
    expect(new URL(uploads[0].url()).searchParams.get('uploadUrl')).toBe(UPLOAD_URL)

    // The guard for the #1156 test below: it checks the species but leaves
    // out `scientificSpeciesUid`, so it passes before and after the fix.
    const saves = api.callsTo('POST', SAVE_PATH)
    expect(saves).toHaveLength(1)
    const [save] = saves
    expect(save.body).toMatchObject({
      type: 'single-tree-registration',
      captureMode: 'off-site',
      // GeoJSON order: longitude first.
      geometry: { type: 'Point', coordinates: [Number(LNG), Number(LAT)] },
      treeCount: 1,
      species: [
        {
          scientificSpeciesId: OAK.id,
          speciesName: OAK.scientificName,
          isUnknown: false,
          speciesCount: 1,
        },
      ],
      tag: 'E2E-001',
      height: 2.5,
      width: 12,
      // Local noon on the picked day (`dateInputToISO`), so the stored date
      // stays on that day in any timezone. The tests run in UTC.
      interventionStartDate: '2026-11-20T12:00:00.000Z',
      interventionEndDate: '2026-11-20T12:00:00.000Z',
      image: UPLOADED_FILE_NAME,
      plantProjectSite: SITES[0].uid,
    })
    // plantProject only builds the URL; the server DTO rejects it in the body.
    expect(save.body).not.toHaveProperty('plantProject')

    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page).toHaveURL(LIST_PAGE)
    // "Done" must not record the tree a second time.
    expect(api.callsTo('POST', SAVE_PATH)).toHaveLength(1)
  })

  test('submitting an empty form lists what is missing and sends nothing', async ({
    page,
    api,
  }) => {
    await openForm(page)
    await submitButton(page).click()

    await expect(errorSummary(page)).toHaveText([
      'At least one species is required',
      'Location must be defined (map selection or file upload)',
      'Tree Image is required',
      'Tree Height is required',
      'Tree Diameter is required',
    ])
    expect(api.callsTo('POST', 'users/presign-url')).toHaveLength(0)
    expect(api.callsTo('POST', SAVE_PATH)).toHaveLength(0)
  })

  test('a height over 200 is refused', async ({ page, api }) => {
    await openForm(page)
    await fillValidSingleTree(page)
    await heightInput(page).fill('250')

    await submitButton(page).click()
    await expect(errorSummary(page)).toHaveText(['Height cannot exceed 200 meters'])
    expect(api.callsTo('POST', SAVE_PATH)).toHaveLength(0)
  })

  // The input's own `step="0.01"` stops the submit in the browser, before the
  // app's check ("Width can have maximum 2 decimal places") ever runs. The user
  // sees the browser's tooltip instead, so check the input's validity.
  test('a width with more than 2 decimals is refused', async ({ page, api }) => {
    await openForm(page)
    await fillValidSingleTree(page)
    await widthInput(page).fill('1.234')

    await submitButton(page).click()
    expect(
      await widthInput(page).evaluate((el: HTMLInputElement) => el.validity.stepMismatch),
    ).toBe(true)
    await expect(page.getByText('Upload Intervention')).toBeHidden()
    expect(api.callsTo('POST', 'users/presign-url')).toHaveLength(0)
    expect(api.callsTo('POST', SAVE_PATH)).toHaveLength(0)
  })

  test('a width of 0 is refused', async ({ page, api }) => {
    await openForm(page)
    await fillValidSingleTree(page)
    await widthInput(page).fill('0')

    await submitButton(page).click()
    await expect(errorSummary(page)).toHaveText(['Width must be greater than 0'])
    expect(api.callsTo('POST', SAVE_PATH)).toHaveLength(0)
  })

  test('a failed save shows "Upload Failed" and "Try Again" saves it once more', async ({
    page,
    api,
    baseURL,
  }) => {
    const uploads = await mockImageUpload(page, baseURL!)
    let attempts = 0
    api.post(SAVE_PATH, () =>
      ++attempts === 1 ? fail(500, 'E2E save failed') : ok({ uid: 'intv_e2e_new' }),
    )

    await openForm(page)
    await fillValidSingleTree(page)
    await submitButton(page).click()

    await expect(page.getByRole('heading', { name: 'Upload Failed' }).first()).toBeVisible()
    await expect(page.getByText('E2E save failed')).toBeVisible()

    await page.getByRole('button', { name: 'Try Again' }).click()
    await expect(page.getByRole('heading', { name: 'Upload Successful!' })).toBeVisible()
    // One retry is one more save, not two.
    const saves = api.callsTo('POST', SAVE_PATH)
    expect(saves).toHaveLength(2)
    expect(saves[1].body).toMatchObject({ image: UPLOADED_FILE_NAME })
    // "Try Again" runs the whole submit again (InterventionUploadModal's
    // handleRetry), so the image goes up once per try: one presign and one
    // upload each. Each try is a single upload, never more.
    expect(api.callsTo('POST', 'users/presign-url')).toHaveLength(2)
    expect(uploads).toHaveLength(2)
  })

  test('an observer sees why they cannot submit', async ({ page, api }) => {
    mockSession(api, { projects: [{ ...MAIN_PROJECT, userRole: 'observer' }] })

    await openForm(page)
    await expect(
      page.getByText("You don't have permission to create interventions for this project."),
    ).toBeVisible()
    await expect(submitButton(page)).toBeDisabled()
    expect(api.callsTo('POST', SAVE_PATH)).toHaveLength(0)
  })

  test('planning mode needs no image and saves to the plan route', async ({
    page,
    api,
  }) => {
    api.post(PLAN_PATH, ok({ uid: 'intv_e2e_plan' }))

    await openForm(page)
    await page.getByRole('switch', { name: 'Toggle planning mode' }).click()
    await expect(page.getByText('Choose Image')).toBeHidden()

    await pickSpecies(page, 'Quercus r', OAK.scientificName)
    await setLocation(page, LAT, LNG)
    await page.getByRole('button', { name: 'Save Plan' }).click()

    await expect(page.getByRole('heading', { name: 'Plan Saved' })).toBeVisible()
    const plans = api.callsTo('POST', PLAN_PATH)
    expect(plans).toHaveLength(1)
    const [plan] = plans
    expect(plan.body).toMatchObject({
      type: 'single-tree-registration',
      geometry: { type: 'Point', coordinates: [Number(LNG), Number(LAT)] },
      species: [{ scientificSpeciesId: OAK.id, isUnknown: false }],
    })
    expect(plan.body).not.toHaveProperty('image')
    expect(api.callsTo('POST', 'users/presign-url')).toHaveLength(0)
    expect(api.callsTo('POST', SAVE_PATH)).toHaveLength(0)
  })

  test('a multi tree polygon from a GeoJSON file is sent with the tree count', async ({
    page,
    api,
  }) => {
    await openForm(page)
    // The radio is sr-only under its card, so click the card like a user does,
    // then check the radio by role.
    await page.getByText('Multi Tree Registration', { exact: true }).click()
    await expect(page.getByRole('radio', { name: 'Multi Tree Registration' })).toBeChecked()
    await pickSpecies(page, 'Quercus r', OAK.scientificName)
    // The button's `title` is its accessible name.
    await page.getByRole('button', { name: 'Increase count' }).click()
    await page.getByRole('button', { name: 'Increase count' }).click()
    await expect(page.getByText('Total Count: 3')).toBeVisible()

    await locationFileInput(page).setInputFiles(geojsonFile('plot.geojson', POLYGON))
    await expect(page.getByText('Location Selected')).toBeVisible()
    await dateInput(page).fill('2026-11-20')

    // No image: it is optional for every type except single tree.
    await submitButton(page).click()
    await expect(page.getByRole('heading', { name: 'Upload Successful!' })).toBeVisible()

    const saves = api.callsTo('POST', SAVE_PATH)
    expect(saves).toHaveLength(1)
    const [save] = saves
    expect(save.body).toMatchObject({
      type: 'multi-tree-registration',
      treeCount: 3,
      species: [{ scientificSpeciesId: OAK.id, isUnknown: false, speciesCount: 3 }],
      geometry: {
        type: 'FeatureCollection',
        features: [{ type: 'Feature', geometry: POLYGON }],
      },
    })
    expect(save.body).not.toHaveProperty('image')
    expect(api.callsTo('POST', 'users/presign-url')).toHaveLength(0)
  })

  test('a single tree refuses a polygon file', async ({ page, api }) => {
    await openForm(page)
    await locationFileInput(page).setInputFiles(geojsonFile('plot.geojson', POLYGON))

    await expect(
      page.getByText('Polygon geometry is not supported. Only Point is allowed.'),
    ).toBeVisible()
    await expect(page.getByText('Location Selected')).toBeHidden()

    await submitButton(page).click()
    await expect(errorSummary(page)).toContainText([
      'Location must be defined (map selection or file upload)',
    ])
    expect(api.callsTo('POST', SAVE_PATH)).toHaveLength(0)
  })

  test('a single tree takes a point file as its location', async ({
    page,
    api,
    baseURL,
  }) => {
    await mockImageUpload(page, baseURL!)

    await openForm(page)
    await locationFileInput(page).setInputFiles(geojsonFile('tree.geojson', POINT))
    await expect(page.getByText('Location Selected')).toBeVisible()

    await pickSpecies(page, 'Quercus r', OAK.scientificName)
    await dateInput(page).fill('2026-11-20')
    await heightInput(page).fill('2.5')
    await widthInput(page).fill('12')
    await chooseImage(page)
    await submitButton(page).click()
    await expect(page.getByRole('heading', { name: 'Upload Successful!' })).toBeVisible()

    const saves = api.callsTo('POST', SAVE_PATH)
    expect(saves).toHaveLength(1)
    // An uploaded file is sent as a FeatureCollection with one feature, not
    // as the bare Point a typed-in location gives. Longitude first.
    expect(saves[0].body).toMatchObject({
      type: 'single-tree-registration',
      treeCount: 1,
      geometry: {
        type: 'FeatureCollection',
        features: [{ type: 'Feature', geometry: POINT }],
      },
    })
  })

  test('a multi tree refuses a point file', async ({ page, api }) => {
    // Known bug, issue #1157. LocationSelector lets every type except single
    // tree upload a Point file, though multi tree is polygon only on the map
    // and in its type config. Remove this line when it is fixed; the test then
    // has to pass. test.fail() passes on any failure, so this test checks the
    // refusal only. "a single tree refuses a polygon file" and the multi tree
    // polygon test cover the rest of the upload box.
    test.fail(true, '#1157: a multi tree accepts a Point file')

    await openForm(page)
    // The radio is sr-only under its card, so click the card like a user does,
    // then check the radio by role.
    await page.getByText('Multi Tree Registration', { exact: true }).click()
    await expect(page.getByRole('radio', { name: 'Multi Tree Registration' })).toBeChecked()
    await locationFileInput(page).setInputFiles(geojsonFile('tree.geojson', POINT))

    await expect(page.getByText(/Point geometry is not supported/)).toBeVisible()
    await expect(page.getByText('Location Selected')).toBeHidden()
    expect(api.callsTo('POST', SAVE_PATH)).toHaveLength(0)
  })

  test('the species uid is sent as the species uid', async ({ page, api, baseURL }) => {
    // Known bug, issue #1156. payloadBuilder fills `scientificSpeciesUid` from
    // `scientificSpeciesId`, so the request carries the number 101 where the
    // uid belongs. Remove this line when it is fixed; the test then has to
    // pass. test.fail() passes on any failure, so this test checks that one
    // field. The first test in this file covers the rest of the body. The
    // marker comes after the save count check, so a duplicate save still fails.
    await mockImageUpload(page, baseURL!)

    await openForm(page)
    await fillValidSingleTree(page)
    await submitButton(page).click()
    await expect(page.getByRole('heading', { name: 'Upload Successful!' })).toBeVisible()

    const saves = api.callsTo('POST', SAVE_PATH)
    expect(saves).toHaveLength(1)
    const [save] = saves
    test.fail(true, '#1156: scientificSpeciesUid holds the numeric species id')
    expect(save.body).toMatchObject({
      species: [{ scientificSpeciesId: OAK.id, scientificSpeciesUid: OAK.uid }],
    })
  })

  test('an unknown species is sent with isUnknown', async ({ page, api, baseURL }) => {
    await mockImageUpload(page, baseURL!)

    await openForm(page)
    await page.getByRole('button', { name: 'Unknown Species' }).click()
    await page.getByPlaceholder('Enter species name').fill('E2E mystery tree')
    await page.getByRole('button', { name: 'Add Species' }).click()
    await expect(page.getByText('Unknown species', { exact: true })).toBeVisible()

    await setLocation(page, LAT, LNG)
    await heightInput(page).fill('1')
    await widthInput(page).fill('3')
    await chooseImage(page)
    await submitButton(page).click()

    await expect(page.getByRole('heading', { name: 'Upload Successful!' })).toBeVisible()
    const saves = api.callsTo('POST', SAVE_PATH)
    expect(saves).toHaveLength(1)
    const [save] = saves
    expect(save.body).toMatchObject({
      species: [
        {
          isUnknown: true,
          speciesName: 'E2E mystery tree',
          otherSpeciesName: 'E2E mystery tree',
        },
      ],
    })
  })
})
