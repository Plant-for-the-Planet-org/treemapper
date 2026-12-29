import type { Page } from '@playwright/test'

import { rawResponse } from '../api-mock'
import { ok } from '../helpers/envelope'
import { MAIN_PROJECT, mockSession } from '../mocks/session'
import {
  EAST_SITE,
  mockSitesPage,
  NORTH_SITE,
  PROJECT_SITES,
  SITE_CONTRIBUTOR,
  SITE_OWNER,
  siteMembersReply,
  SOUTH_SITE,
  square,
} from '../mocks/sites'
import { expect, test } from '../test'

// F6 in docs/e2e-user-flows.md: an owner sets up a site from a file on
// `/project/<uid>/newsite`, then edits it and grants access on
// `/project/<uid>/sites`. Every geometry here comes from a file, never from
// the map.

test.use({ loggedIn: true })

const LIST_PAGE = `/project/${MAIN_PROJECT.uid}/sites`
const FORM_PAGE = `/project/${MAIN_PROJECT.uid}/newsite`
const SITES_PATH = `projects/${MAIN_PROJECT.uid}/sites`
const sitePath = (siteUid: string) => `${SITES_PATH}/${siteUid}`

/** Made-up, about 78 ha, in Germany away from any real project. */
const TEST_POLYGON = square(10.65, 51.12, 0.01)

/** A GeoJSON file to drop on the upload box. */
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

/** The same TEST_POLYGON as KML, with an altitude on every point. */
function kmlFile(name: string) {
  const coordinates = TEST_POLYGON.coordinates[0]
    .map(([lng, lat]) => `${lng},${lat},120`)
    .join(' ')
  return {
    name,
    mimeType: 'application/vnd.google-earth.kml+xml',
    buffer: Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark>
<name>E2E plot</name>
<Polygon><outerBoundaryIs><LinearRing><coordinates>${coordinates}</coordinates></LinearRing></outerBoundaryIs></Polygon>
</Placemark></Document></kml>`,
    ),
  }
}

/** What the upload box sends on for a GeoJSON file of one feature. */
const toUploadedGeoJSON = (geometry: object) => ({
  type: 'FeatureCollection',
  features: [{ type: 'Feature', properties: {}, geometry }],
})

/**
 * The upload box's file input. It is react-dropzone's hidden input, so
 * getByRole cannot see it; getByLabel can, through its `aria-label`.
 */
const siteLocationFileInput = (page: Page) =>
  page.getByLabel('Upload location file')

const nameInput = (page: Page) => page.getByLabel('Site Name')
const descriptionInput = (page: Page) => page.getByLabel('Site Description')
const createButton = (page: Page) =>
  page.getByRole('button', { name: 'Create Site' })

async function openForm(page: Page) {
  await page.goto(FORM_PAGE)
  await expect(
    page.getByRole('heading', { name: 'Create New Site' }),
  ).toBeVisible()
  // The project shows once the bootstrap has picked it. Until then the save
  // URL has no project uid in it.
  await expect(page.getByText(`Project: ${MAIN_PROJECT.name}`)).toBeVisible()
}

async function fillNameAndDescription(page: Page) {
  await nameInput(page).fill('E2E New Plot')
  await descriptionInput(page).fill('A made-up plot for E2E tests.')
}

/**
 * The site names in the list, in order. The cards have no role, so this
 * takes the level 3 headings that start with "E2E": the detail panel's own
 * level 3 headings ("Description", "Access") never do.
 */
const siteNameHeadings = (page: Page) =>
  page.getByRole('heading', { level: 3 }).filter({ hasText: /^E2E / })

async function openList(page: Page) {
  await page.goto(LIST_PAGE)
  // The first site the server sends is selected and shown in the detail panel.
  await expect(
    page.getByRole('heading', { level: 2, name: NORTH_SITE.name }),
  ).toBeVisible()
}

test.describe('F6. Create and edit a site from a file', () => {
  test.beforeEach(async ({ api }) => {
    mockSession(api)
  })

  test.describe('Create site from file', () => {
    test('creates a site from GeoJSON and displays the saved site in the list', async ({
      page,
      api,
    }) => {
      // The list answers with the new site once it has been siteSaved, as the
      // server would, so the refetch on return can be checked.
      let siteSaved = false
      const createdSite = {
        ...EAST_SITE,
        id: 4,
        uid: 'site_e2e_new',
        name: 'E2E New Plot',
      }
      api.get(SITES_PATH, () =>
        ok(siteSaved ? [...PROJECT_SITES, createdSite] : PROJECT_SITES),
      )
      api.post(SITES_PATH, () => {
        siteSaved = true
        return ok(createdSite)
      })

      await openList(page)
      await page.getByRole('button', { name: 'Add Site' }).click()
      await expect(page).toHaveURL(FORM_PAGE)
      await expect(
        page.getByText(`Project: ${MAIN_PROJECT.name}`),
      ).toBeVisible()

      // Nothing filled yet, so the button waits.
      await expect(createButton(page)).toBeDisabled()

      await fillNameAndDescription(page)
      // The radio is sr-only under its card, so click the card like a user
      // does, then check the radio by role.
      await page.getByText('Planted', { exact: true }).click()
      await expect(page.getByRole('radio', { name: /^Planted/ })).toBeChecked()

      await siteLocationFileInput(page).setInputFiles(
        geojsonFile('plot.geojson', TEST_POLYGON),
      )
      await expect(
        page.getByText('Location selected', { exact: true }),
      ).toBeVisible()

      await createButton(page).click()
      await expect(page.getByText('Site created successfully!')).toBeVisible()
      await expect(page).toHaveURL(LIST_PAGE)

      const createSiteRequests = api.callsTo('POST', SITES_PATH)
      expect(createSiteRequests).toHaveLength(1)
      // Exact, not toMatchObject: the server DTO forbids any field it does not
      // know, so an extra one would be a 400.
      expect(createSiteRequests[0].body).toEqual({
        name: 'E2E New Plot',
        description: 'A made-up plot for E2E tests.',
        location: toUploadedGeoJSON(TEST_POLYGON),
        status: 'planted',
      })

      // Back on the list, the sites are fetched again and the new one is there.
      // The mock only lists it after the save, so seeing it proves the refetch.
      // No GET count: in dev, StrictMode runs the list's load effect twice, so
      // the count differs between `npm run dev` and the CI build.
      await expect(
        siteNameHeadings(page).filter({ hasText: 'E2E New Plot' }),
      ).toBeVisible()
    })

    test('creates a site from KML and removes altitude from coordinates', async ({
      page,
      api,
    }) => {
      mockSitesPage(api)
      api.post(SITES_PATH, ok({ ...NORTH_SITE, uid: 'site_e2e_kml' }))

      await openForm(page)
      await fillNameAndDescription(page)
      await siteLocationFileInput(page).setInputFiles(kmlFile('plot.kml'))
      await expect(
        page.getByText('Location selected', { exact: true }),
      ).toBeVisible()

      await createButton(page).click()
      // No toast check here: this test opens the form by URL, so the page's
      // `router.back()` after a save leaves the app (to a blank page). The first
      // test covers the toast, coming from the list.
      await expect.poll(() => api.callsTo('POST', SITES_PATH).length).toBe(1)

      const createSiteRequests = api.callsTo('POST', SITES_PATH)
      const requestBody = createSiteRequests[0].body as {
        location: { features: { geometry: unknown }[] }
      }
      // toEqual, so a third number on any point fails. KML carries extra
      // feature properties (the placemark name), which are not checked.
      expect(requestBody.location.features).toHaveLength(1)
      expect(requestBody.location.features[0].geometry).toEqual(TEST_POLYGON)
      // The site type the form starts with.
      expect(createSiteRequests[0].body).toMatchObject({ status: 'planting' })
    })

    test('rejects a GeoJSON Point file and disables site creation', async ({
      page,
      api,
    }) => {
      await openForm(page)
      await fillNameAndDescription(page)
      await siteLocationFileInput(page).setInputFiles(
        geojsonFile('tree.geojson', {
          type: 'Point',
          coordinates: [10.65, 51.12],
        }),
      )

      await expect(
        page.getByText(
          'Point geometry is not supported. Only Polygon geometry is allowed.',
        ),
      ).toBeVisible()
      await expect(page.getByText('No location selected')).toBeVisible()
      await expect(createButton(page)).toBeDisabled()
      expect(api.callsTo('POST', SITES_PATH)).toHaveLength(0)
    })

    test('shows an error for invalid GeoJSON and allows uploading a valid file', async ({
      page,
    }) => {
      await openForm(page)
      await siteLocationFileInput(page).setInputFiles({
        name: 'broken.geojson',
        mimeType: 'application/geo+json',
        buffer: Buffer.from('{"type": "FeatureCollection",'),
      })

      await expect(page.getByText('Invalid JSON format.')).toBeVisible()
      await expect(page.getByText('No location selected')).toBeVisible()

      await page.getByRole('button', { name: 'Try Again' }).click()
      await expect(page.getByText('Upload location file')).toBeVisible()

      await siteLocationFileInput(page).setInputFiles(
        geojsonFile('plot.geojson', TEST_POLYGON),
      )
      await expect(
        page.getByText('Location selected', { exact: true }),
      ).toBeVisible()
    })

    test('displays an error and keeps the form open when site creation fails', async ({
      page,
      api,
    }) => {
      // createSite catches its own errors and returns them as the body, so the
      // wire status stays 201 while the body says 500
      // (apps/server/src/sites/sites.service.ts). Sent raw to keep that shape.
      api.post(
        SITES_PATH,
        rawResponse({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            message: 'Failed to create site',
            statusCode: 500,
            error: 'create_site_failed',
            data: null,
            code: 'create_site_failed',
          }),
        }),
      )

      await openForm(page)
      await fillNameAndDescription(page)
      await siteLocationFileInput(page).setInputFiles(
        geojsonFile('plot.geojson', TEST_POLYGON),
      )
      await createButton(page).click()

      await expect(page.getByText('Failed to create site')).toBeVisible()
      await expect(page).toHaveURL(FORM_PAGE)
      // The form keeps what was typed, so the user can try again.
      await expect(nameInput(page)).toHaveValue('E2E New Plot')
      await expect(createButton(page)).toBeEnabled()
      expect(api.callsTo('POST', SITES_PATH)).toHaveLength(1)
    })
  })

  test.describe('Edit site', () => {
    test.beforeEach(async ({ api }) => {
      // The site update every edit test saves through.
      api.put(
        sitePath(NORTH_SITE.uid),
        ok({
          status: 'success',
          message: 'Site updated successfully',
          data: null,
        }),
      )
    })

    test('updates the site name without changing its geometry', async ({
      page,
      api,
    }) => {
      mockSitesPage(api)

      await openList(page)
      await page.getByRole('button', { name: 'Edit', exact: true }).click()
      await page
        .getByRole('textbox', { name: 'Site name' })
        .fill('E2E North Plot renamed')
      await page.getByRole('button', { name: 'Save', exact: true }).click()

      await expect(
        page.getByRole('heading', { level: 2, name: 'E2E North Plot renamed' }),
      ).toBeVisible()
      await expect
        .poll(() => api.callsTo('PUT', sitePath(NORTH_SITE.uid)).length)
        .toBe(1)
      // The description is sent back unchanged. One sentence, so the page's
      // cut to two sentences leaves it alone.
      expect(api.callsTo('PUT', sitePath(NORTH_SITE.uid))[0].body).toEqual({
        name: 'E2E North Plot renamed',
        description: NORTH_SITE.description,
      })
    })

    test('preserves the full description when renaming a site', async ({
      page,
      api,
    }) => {
      // test.fail() marks this test as an expected failure.
      // Once issue #1159 is fixed, remove test.fail().
      // The test should then pass normally.
      test.fail(
        true,
        '#1159: editing a site cuts its description to two sentences',
      )

      const longDescription =
        'Oak and beech plot. Fenced in 2025. Next survey in spring.'
      mockSitesPage(api, [{ ...NORTH_SITE, description: longDescription }])

      await openList(page)
      await page.getByRole('button', { name: 'Edit', exact: true }).click()
      await page
        .getByRole('textbox', { name: 'Site name' })
        .fill('E2E North Plot renamed')
      await page.getByRole('button', { name: 'Save', exact: true }).click()

      await expect
        .poll(() => api.callsTo('PUT', sitePath(NORTH_SITE.uid)).length)
        .toBe(1)
      expect(
        api.callsTo('PUT', sitePath(NORTH_SITE.uid))[0].body,
      ).toMatchObject({
        description: longDescription,
      })
    })

    test('replaces the geometry from a file and keeps the name', async ({
      page,
      api,
    }) => {
      mockSitesPage(api)

      await openList(page)
      await page.getByRole('button', { name: 'Edit', exact: true }).click()
      await siteLocationFileInput(page).setInputFiles(
        geojsonFile('plot.geojson', TEST_POLYGON),
      )
      await expect(page.getByText('File uploaded successfully')).toBeVisible()
      await page.getByRole('button', { name: 'Save', exact: true }).click()

      await expect
        .poll(() => api.callsTo('PUT', sitePath(NORTH_SITE.uid)).length)
        .toBe(1)
      expect(api.callsTo('PUT', sitePath(NORTH_SITE.uid))[0].body).toEqual({
        name: NORTH_SITE.name,
        description: NORTH_SITE.description,
        geoJSON: toUploadedGeoJSON(TEST_POLYGON),
      })
    })
  })

  test.describe('Manage site access', () => {
    test('grants site access to a member after confirmation', async ({
      page,
      api,
    }) => {
      mockSitesPage(api)
      // The members list answers as the server would after the grant, because
      // the modal may fetch it again once the sites list reloads.
      let accessGranted = false
      api.get(`${sitePath(NORTH_SITE.uid)}/members`, () =>
        siteMembersReply([
          SITE_OWNER,
          { ...SITE_CONTRIBUTOR, hasAccess: accessGranted },
        ]),
      )
      // The controller returns `{ statusCode, message }`, which the
      // interceptor passes through as it is.
      api.post(`${sitePath(NORTH_SITE.uid)}/access/grant`, () => {
        accessGranted = true
        return { statusCode: 200, message: 'Access granted successfully' }
      })

      await openList(page)
      await page.getByRole('button', { name: 'Manage' }).click()
      const modal = page.getByRole('dialog', { name: 'Manage Site Access' })
      await expect(modal.getByText(SITE_OWNER.name)).toBeVisible()

      await modal.getByRole('tab', { name: /No Access/ }).click()
      await expect(modal.getByText(SITE_CONTRIBUTOR.name)).toBeVisible()
      await modal.getByRole('button', { name: 'Add', exact: true }).click()

      const confirm = page.getByRole('dialog', { name: 'Confirm Action' })
      await expect(
        confirm.getByText(`Grant site access to ${SITE_CONTRIBUTOR.name}?`),
      ).toBeVisible()
      // Counted from here: in dev, StrictMode loads the list twice on mount.
      const siteListRequestsBeforeGrant = api.callsTo('GET', SITES_PATH).length
      await confirm.getByRole('button', { name: 'Confirm' }).click()
      await expect(confirm).toBeHidden()

      const grantAccessRequests = api.callsTo(
        'POST',
        `${sitePath(NORTH_SITE.uid)}/access/grant`,
      )
      expect(grantAccessRequests).toHaveLength(1)
      expect(grantAccessRequests[0].body).toEqual({
        memberUid: SITE_CONTRIBUTOR.uid,
      })
      // The sites list is fetched again after the grant.
      await expect
        .poll(() => api.callsTo('GET', SITES_PATH).length)
        .toBeGreaterThan(siteListRequestsBeforeGrant)

      // The member now has access, so it can be revoked.
      await modal.getByRole('tab', { name: /Has Access/ }).click()
      await expect(modal.getByText(SITE_CONTRIBUTOR.name)).toBeVisible()
      await expect(modal.getByRole('button', { name: 'Revoke' })).toBeVisible()
    })
  })

  test.describe('Site list and permissions', () => {
    test('filters sites by search and status and sorts by area', async ({
      page,
      api,
    }) => {
      mockSitesPage(api)
      await openList(page)

      // Newest first by default.
      await expect(siteNameHeadings(page)).toHaveText([
        EAST_SITE.name,
        SOUTH_SITE.name,
        NORTH_SITE.name,
      ])

      await page.getByRole('textbox', { name: 'Search sites' }).fill('south')
      await expect(siteNameHeadings(page)).toHaveText([SOUTH_SITE.name])
      await expect(page.getByText('1 site', { exact: true })).toBeVisible()
      await page.getByRole('textbox', { name: 'Search sites' }).fill('')

      // The status filter is the page's only combobox.
      await page.getByRole('combobox').click()
      await page.getByRole('option', { name: 'Barren' }).click()
      await expect(siteNameHeadings(page)).toHaveText([SOUTH_SITE.name])
      await page.getByRole('combobox').click()
      await page.getByRole('option', { name: 'Planting' }).click()
      await expect(siteNameHeadings(page)).toHaveText([NORTH_SITE.name])
      await page.getByRole('combobox').click()
      await page.getByRole('option', { name: 'All Status' }).click()

      // The sort buttons are icons; their `title` is the accessible name.
      // The first click sorts largest first, the second smallest first.
      await page.getByRole('button', { name: 'Sort by area' }).click()
      await expect(siteNameHeadings(page)).toHaveText([
        SOUTH_SITE.name,
        EAST_SITE.name,
        NORTH_SITE.name,
      ])
      await page.getByRole('button', { name: 'Sort by area' }).click()
      await expect(siteNameHeadings(page)).toHaveText([
        NORTH_SITE.name,
        EAST_SITE.name,
        SOUTH_SITE.name,
      ])
    })

    test('hides the Add Site button from contributors', async ({
      page,
      api,
    }) => {
      mockSession(api, {
        projects: [{ ...MAIN_PROJECT, userRole: 'contributor' }],
      })
      mockSitesPage(api)

      await openList(page)
      await expect(page.getByRole('button', { name: 'Add Site' })).toBeHidden()
    })
  })
})
