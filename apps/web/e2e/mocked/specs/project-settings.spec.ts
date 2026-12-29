import type { Page } from '@playwright/test'
import type { ApiMock } from '../api-mock'

import { fail, ok } from '../helpers/envelope'
import { mockOverview } from '../mocks/overview'
import {
  MAIN_PROJECT,
  SECOND_PROJECT,
  USER,
  WORKSPACE,
  mockSession,
} from '../mocks/session'
import {
  EXISTING_API_KEY,
  GENERATED_API_KEY,
  LISTED_VALUES_PROJECT,
  NEW_API_KEY,
  NO_API_KEY,
  UPLOADED_PROJECT_IMAGE,
  mockSettingsPage,
} from '../mocks/project-settings'
import { square } from '../mocks/sites'
import {
  TINY_PNG,
  TINY_SVG,
  UPLOADED_FILE_NAME,
  mockImageUpload,
  mockPresign,
  mockPresignRefused,
  oversizedPngFile,
} from '../mocks/uploads'
import { expect, test } from '../test'

// F11 in docs/e2e-user-flows.md: an owner changes project details, the
// location and the features on `/project/<uid>/settings`, and manages the API
// key. One large page, `settings/page.tsx`, with the tab in `?tab=`.
//
// Covered elsewhere, not repeated here:
// - a contributor gets locked fields and a disabled Save (scenario 4):
//   roles/roles-page-access.spec.ts
// - the platform workspace read-only rule (scenario 5): roles/roles-actions.spec.ts

test.use({ loggedIn: true })

const SETTINGS_PAGE = `/project/${MAIN_PROJECT.uid}/settings`
const tabPage = (tab: string) => `${SETTINGS_PAGE}?tab=${tab}`

const PROJECT_PATH = `projects/${MAIN_PROJECT.uid}`
const API_KEY_PATH = `${PROJECT_PATH}/api-key`
const IMAGES_PATH = `${PROJECT_PATH}/images`

const SAVED = 'Project settings updated successfully!'
const NOTHING_TO_SAVE = 'Nothing to save. Your settings are up to date.'
const NO_KEY_YET = 'No API key yet. Generate one to start using the API.'
// How the card shows a key the server holds: only its prefix.
const MASKED_KEY = `${EXISTING_API_KEY.keyPrefix}••••••••`

/** A GeoJSON file to drop on the upload box. Made up, `[lng, lat]`. */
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

const TEST_POINT = { type: 'Point', coordinates: [10.65, 51.12] }

/**
 * The settings page, for a project whose selects all hold a listed value
 * (#1206, see LISTED_VALUES_PROJECT). The bug has its own `test.fail()` test.
 */
function mockListedValuesProject(api: ApiMock) {
  mockSettingsPage(api, { projects: [LISTED_VALUES_PROJECT] })
}

const projectNameInput = (page: Page) => page.getByLabel('Project name')
const targetInput = (page: Page) => page.getByLabel('Target', { exact: true })
const saveButton = (page: Page) =>
  page.getByRole('button', { name: 'Save changes' })

const featureCard = (page: Page, title: string) =>
  page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
// A feature's own switch is named after the feature. Scoped to `page`, not the
// card: "Bulk upload" names both a feature and an approval source.
const featureSwitch = (page: Page, title: string) =>
  page.getByRole('switch', { name: title, exact: true })

const apiCard = (page: Page) => featureCard(page, 'Project API')
const copyKeyButton = (page: Page) =>
  page.getByRole('button', { name: 'Copy API key' })

/** Opens General settings and waits for the project read to fill the form. */
async function openGeneral(page: Page) {
  await page.goto(SETTINGS_PAGE)
  await expect(projectNameInput(page)).toHaveValue(MAIN_PROJECT.name)
}

/**
 * Opens Features once the project read has filled the page. The tab shows
 * nothing from that read until a switch is on, and a read that lands after a
 * click overwrites the switch, so a test that goes straight to `?tab=features`
 * can race it.
 */
async function openFeatures(page: Page) {
  await openGeneral(page)
  await page.getByRole('button', { name: 'Features' }).click()
  await expect(page).toHaveURL(tabPage('features'))
}

test.describe('F11. Project settings and the API key', () => {
  test.beforeEach(({ api }) => {
    mockSession(api)
    mockSettingsPage(api)
  })

  test.describe('general settings', () => {
    test('an owner changes the name and target, and the save sends only those', async ({
      page,
      api,
    }) => {
      mockListedValuesProject(api)
      api.patch(PROJECT_PATH, ok({}))
      await openGeneral(page)

      await projectNameInput(page).fill('E2E Renamed Project')
      await targetInput(page).fill('2500')
      await saveButton(page).click()

      await expect(page.getByText(SAVED)).toBeVisible()
      const saves = api.callsTo('PATCH', PROJECT_PATH)
      expect(saves).toHaveLength(1)
      // Only what differs from the loaded project, and the target as a number.
      expect(saves[0].body).toEqual({
        name: 'E2E Renamed Project',
        target: 2500,
      })
    })

    test('a save with no changes says so and sends nothing', async ({
      page,
      api,
    }) => {
      mockListedValuesProject(api)
      await openGeneral(page)

      await saveButton(page).click()

      await expect(page.getByText(NOTHING_TO_SAVE)).toBeVisible()
      expect(api.callsTo('PATCH', PROJECT_PATH)).toHaveLength(0)
    })

    // #1206: the page empties a select whose loaded value is not in its list
    // (MAIN_PROJECT holds country 'DE' and purpose 'trees'), and the save then
    // sends `country: null, purpose: null`, clearing both on the server. The
    // test above is the guard for the rest of the save.
    test('a save keeps a Country and Purpose that are not in the lists', async ({
      page,
      api,
    }) => {
      api.patch(PROJECT_PATH, ok({}))
      await openGeneral(page)

      await projectNameInput(page).fill('E2E Renamed Project')
      await saveButton(page).click()

      await expect(page.getByText(SAVED)).toBeVisible()
      const saves = api.callsTo('PATCH', PROJECT_PATH)
      expect(saves).toHaveLength(1)
      // Remove this line when #1206 is fixed.
      test.fail(true, '#1206: a save clears a Country or Purpose the select does not list')
      expect(saves[0].body).toEqual({ name: 'E2E Renamed Project' })
    })

    test('a failed save shows the server message, not success', async ({
      page,
      api,
    }) => {
      api.patch(PROJECT_PATH, fail(500, 'E2E save failed'))
      await openGeneral(page)

      await projectNameInput(page).fill('E2E Renamed Project')
      await saveButton(page).click()

      await expect(page.getByText('E2E save failed')).toBeVisible()
      await expect(page.getByText(SAVED)).toHaveCount(0)
      expect(api.callsTo('PATCH', PROJECT_PATH)).toHaveLength(1)
    })

    // Save is a `type="button"` that calls `handleSubmit`, so the browser's
    // own checks (`min`, `type="url"`) never block it and `validateForm`
    // decides. The field state is checked, not its message: the Target hint
    // and its error are the same words.
    for (const { problem, field, value } of [
      { problem: 'an empty name', field: projectNameInput, value: '' },
      { problem: 'a target of 0', field: targetInput, value: '0' },
      { problem: 'a negative target', field: targetInput, value: '-5' },
      {
        problem: 'a website without http',
        field: (page: Page) => page.getByLabel('Project website'),
        value: 'not-a-url',
      },
    ]) {
      test(`a save with ${problem} is refused and sends nothing`, async ({
        page,
        api,
      }) => {
        await openGeneral(page)
        const input = field(page)

        await input.fill(value)
        await saveButton(page).click()

        await expect(
          page.getByText('Please fix the validation errors before saving'),
        ).toBeVisible()
        await expect(input).toHaveAttribute('aria-invalid', 'true')
        expect(api.callsTo('PATCH', PROJECT_PATH)).toHaveLength(0)
      })
    }

    // #1208: `validateForm` only checks "greater than 0", so 2.5 passes, then
    // `prepareDataForApi` drops it (whole numbers only) and `changedFields`
    // sends `target: null` for a project that had one. The server clears
    // `target` on null, so a typo wipes the target and the page says saved.
    // The loop above is the guard. The PATCH is mocked so that, today, the
    // failure comes from the assertion and not from an unmocked call.
    test('a save with a decimal target is refused and sends nothing', async ({
      page,
      api,
    }) => {
      mockListedValuesProject(api)
      api.patch(PROJECT_PATH, ok({}))
      await openGeneral(page)
      await expect(targetInput(page)).toHaveValue(String(MAIN_PROJECT.target))

      await targetInput(page).fill('2.5')
      await saveButton(page).click()

      // Remove this line when #1208 is fixed.
      test.fail(true, '#1208: a decimal target is dropped and clears the stored target')
      await expect(targetInput(page)).toHaveAttribute('aria-invalid', 'true')
      expect(api.callsTo('PATCH', PROJECT_PATH)).toHaveLength(0)
    })

    test('an owner adds a project image', async ({ page, api, baseURL }) => {
      mockPresign(api)
      const uploads = await mockImageUpload(page, baseURL!)
      api.post(IMAGES_PATH, ok(UPLOADED_PROJECT_IMAGE))
      await openGeneral(page)
      await expect(page.getByText('No images yet')).toBeVisible()

      // The input is `sr-only` inside the "Add image" label.
      await page.getByLabel('Add image').setInputFiles(TINY_PNG)

      await expect(page.getByText('Image uploaded successfully')).toBeVisible()
      await expect(
        page.getByRole('img', { name: TINY_PNG.name }),
      ).toBeVisible()

      const presigns = api.callsTo('POST', 'users/presign-url')
      expect(presigns).toHaveLength(1)
      expect(presigns[0].body).toEqual({
        fileName: TINY_PNG.name,
        fileType: TINY_PNG.mimeType,
        folder: 'project',
      })
      expect(uploads).toHaveLength(1)
      const adds = api.callsTo('POST', IMAGES_PATH)
      expect(adds).toHaveLength(1)
      expect(adds[0].body).toEqual({
        filename: UPLOADED_FILE_NAME,
        originalName: TINY_PNG.name,
        mimeType: TINY_PNG.mimeType,
      })
    })

    // `accept="image/*"` only filters the file picker, so an SVG reaches the
    // presign, which refuses it inside a 200 envelope.
    test('an SVG is refused at presign and nothing is uploaded', async ({
      page,
      api,
      baseURL,
    }) => {
      mockPresignRefused(api)
      const uploads = await mockImageUpload(page, baseURL!)
      await openGeneral(page)

      await page.getByLabel('Add image').setInputFiles(TINY_SVG)

      await expect(page.getByText('Failed to get upload URL')).toBeVisible()
      expect(api.callsTo('POST', 'users/presign-url')).toHaveLength(1)
      expect(uploads).toHaveLength(0)
      expect(api.callsTo('POST', IMAGES_PATH)).toHaveLength(0)
      await expect(page.getByText('No images yet')).toBeVisible()
      await expect(page.getByLabel('Add image')).toBeEnabled()
    })

    test('a failed upload to storage saves no image record', async ({
      page,
      api,
      baseURL,
    }) => {
      mockPresign(api)
      const uploads = await mockImageUpload(page, baseURL!, { status: 502 })
      await openGeneral(page)

      await page.getByLabel('Add image').setInputFiles(TINY_PNG)

      await expect(page.getByText('Upload to storage failed')).toBeVisible()
      expect(api.callsTo('POST', 'users/presign-url')).toHaveLength(1)
      expect(uploads).toHaveLength(1)
      expect(api.callsTo('POST', IMAGES_PATH)).toHaveLength(0)
      await expect(page.getByText('No images yet')).toBeVisible()
    })

    // The page throws its own message here, so the server's words are lost.
    // The file is already in storage by then, with no record pointing at it.
    test('a failed image record save adds no image', async ({
      page,
      api,
      baseURL,
    }) => {
      mockPresign(api)
      const uploads = await mockImageUpload(page, baseURL!)
      api.post(IMAGES_PATH, fail(500, 'E2E image save failed'))
      await openGeneral(page)

      await page.getByLabel('Add image').setInputFiles(TINY_PNG)

      await expect(page.getByText('Failed to save image record')).toBeVisible()
      expect(api.callsTo('POST', 'users/presign-url')).toHaveLength(1)
      expect(uploads).toHaveLength(1)
      expect(api.callsTo('POST', IMAGES_PATH)).toHaveLength(1)
      await expect(page.getByRole('img', { name: TINY_PNG.name })).toHaveCount(0)
      await expect(page.getByText('No images yet')).toBeVisible()
    })

    test('an image over 10MB is refused before any request', async ({
      page,
      api,
    }) => {
      await openGeneral(page)

      await page.getByLabel('Add image').setInputFiles(oversizedPngFile())

      await expect(page.getByText('Image must be less than 10MB')).toBeVisible()
      expect(api.callsTo('POST', 'users/presign-url')).toHaveLength(0)
      await expect(page.getByText('No images yet')).toBeVisible()
    })

    test.describe('deleting an image', () => {
      const IMAGE_PATH = `${IMAGES_PATH}/${UPLOADED_PROJECT_IMAGE.uid}`
      const projectImage = (page: Page) =>
        page.getByRole('img', { name: UPLOADED_PROJECT_IMAGE.originalName })

      // The Delete button sits in an overlay that covers the image and only
      // shows on hover, so the image itself cannot be hovered. `click()` moves
      // the pointer onto the button first, which is what a user does.
      const deleteButton = (page: Page) =>
        page.getByRole('button', { name: `Delete ${UPLOADED_PROJECT_IMAGE.originalName}` })

      /** Opens General with one project image. */
      async function openWithImage(page: Page, api: ApiMock) {
        api.get(IMAGES_PATH, ok([UPLOADED_PROJECT_IMAGE]))
        await openGeneral(page)
        await expect(projectImage(page)).toBeVisible()
      }

      test('an owner deletes a project image', async ({ page, api }) => {
        api.delete(IMAGE_PATH, ok({}))
        await openWithImage(page, api)

        await deleteButton(page).click()

        await expect(page.getByText('Image deleted')).toBeVisible()
        await expect(projectImage(page)).toHaveCount(0)
        await expect(page.getByText('No images yet')).toBeVisible()
        expect(api.callsTo('DELETE', IMAGE_PATH)).toHaveLength(1)
      })

      // The page shows its own message, not the server's.
      test('a failed delete keeps the image', async ({ page, api }) => {
        api.delete(IMAGE_PATH, fail(500, 'E2E image delete failed'))
        await openWithImage(page, api)

        await deleteButton(page).click()

        await expect(page.getByText('Failed to delete image')).toBeVisible()
        await expect(projectImage(page)).toBeVisible()
        expect(api.callsTo('DELETE', IMAGE_PATH)).toHaveLength(1)
      })
    })
  })

  test.describe('location', () => {
    async function pickPoint(page: Page) {
      await page.goto(tabPage('location'))
      await page
        .getByLabel('Upload location file')
        .setInputFiles(geojsonFile('centre.geojson', TEST_POINT))
      await expect(
        page.getByRole('heading', { name: 'File uploaded successfully' }),
      ).toBeVisible()
    }

    test('an owner updates the location from a GeoJSON file', async ({
      page,
      api,
    }) => {
      api.patch(PROJECT_PATH, ok({}))
      await pickPoint(page)

      await page.getByRole('button', { name: 'Update location' }).click()

      await expect(
        page.getByText('Project location updated successfully!'),
      ).toBeVisible()
      const saves = api.callsTo('PATCH', PROJECT_PATH)
      expect(saves).toHaveLength(1)
      expect(saves[0].body).toEqual({
        originalGeometry: {
          type: 'FeatureCollection',
          features: [{ type: 'Feature', properties: {}, geometry: TEST_POINT }],
        },
      })
    })

    test('a failed location update shows the server message', async ({
      page,
      api,
    }) => {
      api.patch(PROJECT_PATH, fail(500, 'E2E location failed'))
      await pickPoint(page)

      await page.getByRole('button', { name: 'Update location' }).click()

      await expect(page.getByText('E2E location failed')).toBeVisible()
      await expect(
        page.getByText('Project location updated successfully!'),
      ).toHaveCount(0)
      expect(api.callsTo('PATCH', PROJECT_PATH)).toHaveLength(1)
    })

    // The settings page mounts `GeoJSONUpload` with its default, Point only.
    // The component's other checks are covered in sites.spec.ts.
    test('a Polygon file is refused: the project location is a point', async ({
      page,
    }) => {
      await page.goto(tabPage('location'))

      await page
        .getByLabel('Upload location file')
        .setInputFiles(geojsonFile('plot.geojson', square(10.65, 51.12, 0.001)))

      await expect(page.getByRole('heading', { name: 'Upload failed' })).toBeVisible()
      await expect(
        page.getByText('Polygon geometry is not supported. Only Point geometry is allowed.'),
      ).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'File uploaded successfully' }),
      ).toHaveCount(0)
    })

    // #1209: with no location chosen, "Update location" sends
    // `{ originalGeometry: null }`. The server ignores the null, but the page
    // reports success and empties the map. The issue allows either fix (a
    // disabled button or a "pick a location first" message); this asserts the
    // first, so change it if the fix takes the second. "Nothing was sent"
    // cannot be checked on its own without a fixed wait. The file update test
    // above is the guard.
    test('"Update location" is disabled until a location is chosen', async ({
      page,
    }) => {
      // MAIN_PROJECT has no location. An enabled Save shows the owner can
      // edit, so a disabled button below is not the read-only state.
      await openGeneral(page)
      await expect(saveButton(page)).toBeEnabled()
      await page.getByRole('button', { name: 'Location', exact: true }).click()
      await expect(page.getByLabel('Upload location file')).toBeAttached()

      // Remove this line when #1209 is fixed.
      test.fail(true, '#1209: "Update location" with no location reports a false success')
      await expect(
        page.getByRole('button', { name: 'Update location' }),
      ).toBeDisabled()
    })
  })

  test.describe('features', () => {
    test('an owner turns on the approval board and saves it', async ({
      page,
      api,
    }) => {
      mockListedValuesProject(api)
      api.patch(PROJECT_PATH, ok({}))
      await openFeatures(page)

      await featureSwitch(page, 'Approval board').click()
      await expect(featureSwitch(page, 'Approval board')).toBeChecked()
      // The sources to gate show once the board is on, all on by default.
      const board = featureCard(page, 'Approval board')
      await expect(board.getByText('Web dashboard')).toBeVisible()
      await expect(board.getByText('Mobile app')).toBeVisible()
      await expect(board.getByText('Require approval for sites')).toBeVisible()

      await saveButton(page).click()

      await expect(page.getByText(SAVED)).toBeVisible()
      const saves = api.callsTo('PATCH', PROJECT_PATH)
      expect(saves).toHaveLength(1)
      // The approval settings did not change, so they are not sent.
      expect(saves[0].body).toEqual({ approvalBoardEnabled: true })
    })

    test('the stored approval sources show, and a change saves only those', async ({
      page,
      api,
    }) => {
      // Listed values, so #1206 adds nothing to the body.
      api
        .get(
          PROJECT_PATH,
          ok({
            ...LISTED_VALUES_PROJECT,
            approvalBoardEnabled: true,
            approvalSettings: {
              sources: { web: true, bulk: true, mobile: false },
              siteApprovalRequired: true,
            },
          }),
        )
        .patch(PROJECT_PATH, ok({}))
      await openFeatures(page)
      // Inside the card: "Bulk upload" also names the Bulk upload feature.
      const source = (name: string) =>
        featureCard(page, 'Approval board').getByRole('switch', { name, exact: true })

      await expect(featureSwitch(page, 'Approval board')).toBeChecked()
      await expect(source('Web dashboard')).toBeChecked()
      await expect(source('Bulk upload')).toBeChecked()
      await expect(source('Mobile app')).not.toBeChecked()
      await expect(source('Require approval for sites')).toBeChecked()

      await source('Mobile app').click()
      await source('Web dashboard').click()
      await saveButton(page).click()

      await expect(page.getByText(SAVED)).toBeVisible()
      const saves = api.callsTo('PATCH', PROJECT_PATH)
      expect(saves).toHaveLength(1)
      expect(saves[0].body).toEqual({
        approvalSettings: {
          sources: { web: false, bulk: true, mobile: true },
          siteApprovalRequired: true,
        },
      })
    })

    test('an owner turns on the API, generates a key, and the key shows only once', async ({
      page,
      api,
      context,
      baseURL,
    }) => {
      const generated = () => api.callsTo('POST', API_KEY_PATH).length > 0
      api
        .get(PROJECT_PATH, () =>
          ok({
            ...MAIN_PROJECT,
            apiEnabled: api.callsTo('PATCH', PROJECT_PATH).length > 0,
          }),
        )
        .patch(PROJECT_PATH, ok({}))
        .get(API_KEY_PATH, () => ok(generated() ? EXISTING_API_KEY : NO_API_KEY))
        .post(API_KEY_PATH, ok(GENERATED_API_KEY))
      await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
        origin: new URL(baseURL!).origin,
      })
      await openFeatures(page)

      // Off by default: no key controls until the API is on.
      await expect(featureSwitch(page, 'Project API')).not.toBeChecked()
      await expect(
        page.getByRole('button', { name: 'Generate API key' }),
      ).toHaveCount(0)

      await featureSwitch(page, 'Project API').click()
      await expect(page.getByText('API access enabled')).toBeVisible()
      const toggles = api.callsTo('PATCH', PROJECT_PATH)
      expect(toggles).toHaveLength(1)
      expect(toggles[0].body).toEqual({ apiEnabled: true })
      await expect(page.getByText(NO_KEY_YET)).toBeVisible()

      await page.getByRole('button', { name: 'Generate API key' }).click()

      await expect(apiCard(page).getByText(NEW_API_KEY)).toBeVisible()
      await expect(
        page.getByText('Copy this key now. For security, you will not be able to see it again.'),
      ).toBeVisible()
      expect(api.callsTo('POST', API_KEY_PATH)).toHaveLength(1)

      await copyKeyButton(page).click()
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        NEW_API_KEY,
      )

      // After a reload the server only knows the prefix.
      await page.reload()
      await expect(apiCard(page).getByText(MASKED_KEY)).toBeVisible()
      await expect(page.getByText(NEW_API_KEY)).toHaveCount(0)
    })

    test('an owner revokes the API key', async ({ page, api }) => {
      api
        .get(PROJECT_PATH, ok({ ...MAIN_PROJECT, apiEnabled: true }))
        .get(API_KEY_PATH, ok(EXISTING_API_KEY))
        .delete(API_KEY_PATH, ok({ revoked: true }))
      await page.goto(tabPage('features'))
      await expect(apiCard(page).getByText(MASKED_KEY)).toBeVisible()

      await page.getByRole('button', { name: 'Revoke' }).click()

      await expect(page.getByText('API key revoked')).toBeVisible()
      await expect(page.getByText(NO_KEY_YET)).toBeVisible()
      expect(api.callsTo('DELETE', API_KEY_PATH)).toHaveLength(1)
    })

    test('a failed key generation shows the server message and no key', async ({
      page,
      api,
    }) => {
      api
        .get(PROJECT_PATH, ok({ ...MAIN_PROJECT, apiEnabled: true }))
        .post(API_KEY_PATH, fail(500, 'E2E generate failed'))
      await page.goto(tabPage('features'))

      await page.getByRole('button', { name: 'Generate API key' }).click()

      await expect(page.getByText('E2E generate failed')).toBeVisible()
      await expect(
        page.getByText('Copy this key now. For security, you will not be able to see it again.'),
      ).toHaveCount(0)
      await expect(page.getByText(NO_KEY_YET)).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Generate API key' }),
      ).toBeEnabled()
      expect(api.callsTo('POST', API_KEY_PATH)).toHaveLength(1)
    })

    test('a failed revoke shows the server message and keeps the key', async ({
      page,
      api,
    }) => {
      api
        .get(PROJECT_PATH, ok({ ...MAIN_PROJECT, apiEnabled: true }))
        .get(API_KEY_PATH, ok(EXISTING_API_KEY))
        .delete(API_KEY_PATH, fail(500, 'E2E revoke failed'))
      await page.goto(tabPage('features'))
      await expect(apiCard(page).getByText(MASKED_KEY)).toBeVisible()

      await page.getByRole('button', { name: 'Revoke' }).click()

      await expect(page.getByText('E2E revoke failed')).toBeVisible()
      await expect(page.getByText('API key revoked')).toHaveCount(0)
      await expect(apiCard(page).getByText(MASKED_KEY)).toBeVisible()
      await expect(page.getByRole('button', { name: 'Revoke' })).toBeEnabled()
      expect(api.callsTo('DELETE', API_KEY_PATH)).toHaveLength(1)
    })

    test('after a revoke the owner generates a new key', async ({
      page,
      api,
    }) => {
      // The server's status: a key until the DELETE, none after it, and the
      // new key once the POST lands (the page reads it again after a generate).
      const keyStatus = () =>
        api.callsTo('POST', API_KEY_PATH).length > 0 ||
        api.callsTo('DELETE', API_KEY_PATH).length === 0
          ? EXISTING_API_KEY
          : NO_API_KEY
      api
        .get(PROJECT_PATH, ok({ ...MAIN_PROJECT, apiEnabled: true }))
        .get(API_KEY_PATH, () => ok(keyStatus()))
        .delete(API_KEY_PATH, ok({ revoked: true }))
        .post(API_KEY_PATH, ok(GENERATED_API_KEY))
      await page.goto(tabPage('features'))
      await expect(apiCard(page).getByText(MASKED_KEY)).toBeVisible()

      await page.getByRole('button', { name: 'Revoke' }).click()
      await expect(page.getByText(NO_KEY_YET)).toBeVisible()
      await page.getByRole('button', { name: 'Generate API key' }).click()

      await expect(apiCard(page).getByText(NEW_API_KEY)).toBeVisible()
      const writes = api.calls
        .filter(c => c.method !== 'GET')
        .map(c => `${c.method} ${c.path}`)
      expect(writes).toEqual([
        `DELETE ${API_KEY_PATH}`,
        `POST ${API_KEY_PATH}`,
      ])
    })

    // Turning API access off only flips `apiEnabled`; the key stays on the
    // server (the public API refuses it while access is off).
    test('turning off API access keeps the key', async ({ page, api }) => {
      api
        .get(PROJECT_PATH, ok({ ...MAIN_PROJECT, apiEnabled: true }))
        .get(API_KEY_PATH, ok(EXISTING_API_KEY))
        .patch(PROJECT_PATH, ok({}))
      await page.goto(tabPage('features'))
      await expect(apiCard(page).getByText(MASKED_KEY)).toBeVisible()

      await featureSwitch(page, 'Project API').click()

      await expect(page.getByText('API access disabled')).toBeVisible()
      await expect(featureSwitch(page, 'Project API')).not.toBeChecked()
      await expect(apiCard(page).getByText(MASKED_KEY)).toHaveCount(0)

      await featureSwitch(page, 'Project API').click()

      await expect(page.getByText('API access enabled')).toBeVisible()
      await expect(apiCard(page).getByText(MASKED_KEY)).toBeVisible()
      const toggles = api.callsTo('PATCH', PROJECT_PATH)
      expect(toggles.map(t => t.body)).toEqual([
        { apiEnabled: false },
        { apiEnabled: true },
      ])
      expect(api.callsTo('DELETE', API_KEY_PATH)).toHaveLength(0)
    })

    test.describe('regenerating the key', () => {
      const REGENERATE_WARNING =
        'Regenerating will immediately invalidate the current key. Any integrations using it will stop working.'

      /** Opens Features with a key in place and asks to regenerate it. */
      async function askToRegenerate(page: Page, api: ApiMock) {
        api
          .get(PROJECT_PATH, ok({ ...MAIN_PROJECT, apiEnabled: true }))
          .get(API_KEY_PATH, ok(EXISTING_API_KEY))
        await page.goto(tabPage('features'))
        await expect(apiCard(page).getByText(MASKED_KEY)).toBeVisible()
        await page.getByRole('button', { name: 'Regenerate' }).click()
        await expect(page.getByText(REGENERATE_WARNING)).toBeVisible()
      }

      test('an owner confirms and gets a new key', async ({ page, api }) => {
        api.post(API_KEY_PATH, ok(GENERATED_API_KEY))
        await askToRegenerate(page, api)

        await page.getByRole('button', { name: 'Yes, regenerate' }).click()

        await expect(apiCard(page).getByText(NEW_API_KEY)).toBeVisible()
        await expect(copyKeyButton(page)).toBeVisible()
        await expect(page.getByText(REGENERATE_WARNING)).toHaveCount(0)
        expect(api.callsTo('POST', API_KEY_PATH)).toHaveLength(1)
      })

      // The POST is not mocked, so the API mock also fails the test if the
      // page sends one.
      test('an owner who cancels keeps the old key and sends nothing', async ({
        page,
        api,
      }) => {
        await askToRegenerate(page, api)

        await page.getByRole('button', { name: 'Cancel' }).click()

        await expect(page.getByText(REGENERATE_WARNING)).toHaveCount(0)
        await expect(apiCard(page).getByText(MASKED_KEY)).toBeVisible()
        expect(api.callsTo('POST', API_KEY_PATH)).toHaveLength(0)
      })
    })

    // #1210: `loadStatus` keeps `status` null when the status read fails, and
    // the card renders `status?.exists ? <key> : <No API key yet>`, so a failed
    // read looks like "no key". "Generate API key" then replaces a live key on
    // the server (it upserts on the project) without the regenerate warning.
    // The page should say the status could not be loaded and not offer
    // Generate. The generate, copy and revoke tests above are the guard.
    test('a failed key status read does not offer "Generate API key"', async ({
      page,
      api,
    }) => {
      api
        .get(PROJECT_PATH, ok({ ...MAIN_PROJECT, apiEnabled: true }))
        .get(API_KEY_PATH, fail(500, 'E2E status failed'))
      await page.goto(tabPage('features'))
      await expect(featureSwitch(page, 'Project API')).toBeChecked()
      await expect.poll(() => api.callsTo('GET', API_KEY_PATH).length).toBeGreaterThan(0)

      // Remove this line when #1210 is fixed.
      test.fail(true, '#1210: a failed key status read shows "No API key yet"')
      await expect(page.getByText(NO_KEY_YET)).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Generate API key' }),
      ).toHaveCount(0)
    })

    test('a refused API switch turns back off and shows the server message', async ({
      page,
      api,
    }) => {
      api.patch(PROJECT_PATH, fail(403, 'E2E not allowed'))
      await openFeatures(page)
      await expect(featureSwitch(page, 'Project API')).not.toBeChecked()

      await featureSwitch(page, 'Project API').click()

      await expect(page.getByText('E2E not allowed')).toBeVisible()
      await expect(featureSwitch(page, 'Project API')).not.toBeChecked()
      expect(api.callsTo('PATCH', PROJECT_PATH)).toHaveLength(1)
    })
  })

  test.describe('danger zone', () => {
    const deleteButton = (page: Page) =>
      page.getByRole('button', { name: 'Delete project' })
    const confirmButton = (page: Page) =>
      page.getByRole('button', { name: 'Yes, delete forever' })

    test('an owner who cancels the delete sends nothing', async ({
      page,
      api,
    }) => {
      await page.goto(tabPage('danger'))

      await deleteButton(page).click()
      await expect(
        page.getByText(`Are you absolutely sure you want to delete "${MAIN_PROJECT.name}"?`),
      ).toBeVisible()
      await page.getByRole('button', { name: 'Cancel' }).click()

      await expect(confirmButton(page)).toHaveCount(0)
      await expect(deleteButton(page)).toBeVisible()
      expect(api.callsTo('DELETE', PROJECT_PATH)).toHaveLength(0)
    })

    // Where the user lands after the reload is checked in the next test
    // (#1207), so this one stays the guard for the delete itself.
    test('an owner deletes the project after confirming', async ({
      page,
      api,
    }) => {
      api.delete(PROJECT_PATH, ok({}))
      await page.goto(tabPage('danger'))
      await expect(deleteButton(page)).toBeVisible()
      const loadsBefore = api.callsTo('GET', 'users/me').length

      await deleteButton(page).click()
      await confirmButton(page).click()

      await expect.poll(() => api.callsTo('DELETE', PROJECT_PATH).length).toBe(1)
      // The page reloads, which runs the bootstrap again.
      await expect
        .poll(() => api.callsTo('GET', 'users/me').length)
        .toBeGreaterThan(loadsBefore)
      expect(api.callsTo('DELETE', PROJECT_PATH)).toHaveLength(1)
    })

    // #1207: `handleDeleteProject` ends in `window.location.reload()`, so the
    // page reloads the deleted project's own URL and shows "Project not found".
    // The user should leave the deleted project instead. After the DELETE the
    // mocks answer as the server would: the project is gone from the list and
    // its read is a 404, and the user's main project is the second one.
    test('after a delete the owner leaves the deleted project', async ({
      page,
      api,
    }) => {
      let deleted = false
      const remaining = () =>
        deleted ? [SECOND_PROJECT] : [MAIN_PROJECT, SECOND_PROJECT]
      api
        .get('users/me', () =>
          ok({
            ...USER,
            primaryProjectUid: deleted ? SECOND_PROJECT.uid : MAIN_PROJECT.uid,
          }),
        )
        .get('projects', () => ok({ projects: remaining(), workspaces: [WORKSPACE] }))
        .get(/^projects\/[^/]+$/, ({ path }) => {
          const project = remaining().find(p => p.uid === path.split('/')[1])
          return project ? ok(project) : fail(404, 'Project not found')
        })
        .delete(PROJECT_PATH, () => {
          deleted = true
          return ok({})
        })
      // Wherever the fix sends the user, a project overview is the likely end.
      mockOverview(api)
      await page.goto(tabPage('danger'))
      await expect(deleteButton(page)).toBeVisible()

      await deleteButton(page).click()
      await confirmButton(page).click()
      await expect.poll(() => api.callsTo('DELETE', PROJECT_PATH).length).toBe(1)

      // Remove this line when #1207 is fixed.
      test.fail(true, '#1207: after a delete the page reloads the deleted project')
      await expect(page).not.toHaveURL(new RegExp(`/project/${MAIN_PROJECT.uid}(/|$)`))
      await expect(page.getByRole('heading', { name: 'Project not found' })).toHaveCount(0)
    })

    test('a failed delete shows the server message and keeps the page', async ({
      page,
      api,
    }) => {
      api.delete(PROJECT_PATH, fail(500, 'E2E delete failed'))
      await page.goto(tabPage('danger'))
      await expect(deleteButton(page)).toBeVisible()
      const loadsBefore = api.callsTo('GET', 'users/me').length

      await deleteButton(page).click()
      await confirmButton(page).click()

      await expect(page.getByText('E2E delete failed')).toBeVisible()
      await expect(deleteButton(page)).toBeVisible()
      expect(api.callsTo('DELETE', PROJECT_PATH)).toHaveLength(1)
      expect(api.callsTo('GET', 'users/me')).toHaveLength(loadsBefore)
    })
  })
})
