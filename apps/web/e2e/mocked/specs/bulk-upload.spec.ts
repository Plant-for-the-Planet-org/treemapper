import type { Page } from '@playwright/test'
import type { Cell } from 'write-excel-file/node'
import type { ApiMock, MockRequest } from '../api-mock'

import writeXlsxFile from 'write-excel-file/node'
import { networkError } from '../api-mock'
import { fail, ok } from '../helpers/envelope'
import { topBarButton } from '../helpers/top-bar'
import { mockInterventionList } from '../mocks/interventions'
import { MAIN_PROJECT, mockSession } from '../mocks/session'
import { mockSitesPage, NORTH_SITE } from '../mocks/sites'
import { expect, test } from '../test'

// F7 in docs/e2e-user-flows.md: an owner brings interventions in from a CSV
// on `/project/<uid>/bulkupload`, in four steps: Site, Upload, Validate,
// Success. The last step posts on mount. Validation rules are not all walked
// here; they belong in unit tests.

test.use({ loggedIn: true })

const UPLOAD_PAGE = `/project/${MAIN_PROJECT.uid}/bulkupload`
const LIST_PAGE = `/project/${MAIN_PROJECT.uid}/intervention`
const BULK_PATH = `interventions/projects/${MAIN_PROJECT.uid}/bulk`
const SITES_PATH = `projects/${MAIN_PROJECT.uid}/sites`

/** The columns of the downloadable template (`src/utils/bulktemplate.ts`). */
const TEMPLATE_COLUMNS = [
  'TYPE',
  'PLANTATION START DATE',
  'PLANTATION END DATE',
  'LATITUDE',
  'LONGITUDE',
  'ELEVATION',
  'AVERAGE PLANT HEIGHT',
  'AVERAGE PLANT DIAMETER',
  'TREES PLANTED',
  'NUMBER OF PEOPLE INVOLVED',
  'SPECIES',
  'TAG',
  'LOCATION NAME',
  'PERSON NAME',
  'ID',
  'DESIGNATION',
  'COMMENT',
] as const

type CsvRow = Partial<Record<(typeof TEMPLATE_COLUMNS)[number], string>>

// Made up, in Germany away from any real project. Dates are in the past, so
// the "start date cannot be in the future" rule never fires.
const SINGLE_ROW: CsvRow = {
  TYPE: 'Single',
  'PLANTATION START DATE': '01/03/2026',
  'PLANTATION END DATE': '02/03/2026',
  LATITUDE: '51.123',
  LONGITUDE: '10.654',
  'AVERAGE PLANT HEIGHT': '1.5',
  'TREES PLANTED': '1',
  SPECIES: 'Quercus robur',
  TAG: 'E2E-A',
  'LOCATION NAME': 'E2E Hill',
  ID: 'E2E-001',
}

/** Two species, so the page splits the 10 trees into numbers (5 and 5). */
const MULTI_ROW: CsvRow = {
  TYPE: 'Multi',
  'PLANTATION START DATE': '01/03/2026',
  'PLANTATION END DATE': '02/03/2026',
  LATITUDE: '51.124',
  LONGITUDE: '10.655',
  'TREES PLANTED': '10',
  SPECIES: 'Quercus robur, Fagus sylvatica',
  TAG: 'E2E-B',
  'LOCATION NAME': 'E2E Valley',
  ID: 'E2E-002',
}

const BAD_LATITUDE_ROW: CsvRow = { ...MULTI_ROW, LATITUDE: '95' }

/** A CSV in the template's columns. Missing cells are left empty. */
function csvFile(name: string, rows: CsvRow[]) {
  const cell = (value = '') =>
    /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
  const lines = [
    TEMPLATE_COLUMNS.join(','),
    ...rows.map(row =>
      TEMPLATE_COLUMNS.map(column => cell(row[column])).join(','),
    ),
  ]
  return {
    name,
    mimeType: 'text/csv',
    buffer: Buffer.from(lines.join('\n') + '\n'),
  }
}

const DATE_COLUMNS = new Set<string>([
  'PLANTATION START DATE',
  'PLANTATION END DATE',
])
const NUMBER_COLUMNS = new Set<string>([
  'LATITUDE',
  'LONGITUDE',
  'AVERAGE PLANT HEIGHT',
  'TREES PLANTED',
])

/**
 * The same rows as an .xlsx file, typed the way Excel stores them: dates as
 * date cells, figures as number cells. Each header has spaces around it, as
 * hand-edited sheets often do, so the upload must trim them. Dates are built
 * with Date.UTC so the file is the same in any timezone.
 */
async function xlsxFile(name: string, rows: CsvRow[]) {
  const cell = (column: string, value?: string): Cell => {
    if (!value) return null
    if (DATE_COLUMNS.has(column)) {
      const [day, month, year] = value.split('/').map(Number)
      return {
        value: new Date(Date.UTC(year, month - 1, day)),
        type: Date,
        format: 'dd/mm/yyyy',
      }
    }
    if (NUMBER_COLUMNS.has(column)) return { value: Number(value), type: Number }
    return { value, type: String }
  }
  const buffer = await writeXlsxFile([
    TEMPLATE_COLUMNS.map(column => ({ value: ` ${column} `, type: String })),
    ...rows.map(row => TEMPLATE_COLUMNS.map(column => cell(column, row[column]))),
  ]).toBuffer()
  return {
    name,
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer,
  }
}

type Failed = { uid: string; error: string }

/**
 * What `POST interventions/projects/<uid>/bulk` returns, inside the envelope
 * (`bulkInterventionUpload` in apps/server/src/interventions/interventions.service.ts).
 */
function bulkReply(sent: { clientId: string }[], failed: Failed[] = []) {
  const failedIds = new Set(failed.map(f => f.uid))
  const saved = sent.filter(row => !failedIds.has(row.clientId))
  return ok({
    totalProcessed: sent.length,
    passed: saved.length,
    failed: failed.length,
    failedInterventionUid: failed,
    successfulInterventions: saved.map(row => row.clientId),
  })
}

/** Saves every row it is sent. */
const saveAll = (req: MockRequest) =>
  bulkReply(req.body as { clientId: string }[])

/**
 * One row as the browser sends it (`transformDataForUpload` in
 * bulkupload/component/UploadSuccess.tsx), after JSON: Dates arrive as ISO
 * strings and keys holding `undefined` are dropped. Written out here rather
 * than imported from the server DTO, which is typed `any` and is not the
 * browser's contract.
 */
type SentSpecies = {
  clientId: string
  speciesName: string
  otherSpeciesName: string
  count: number
  isUnknown: boolean
  createdAt: string
  updatedAt: string
}

type SentRow = {
  clientId: string
  type: 'single-tree-registration' | 'multi-tree-registration'
  plantProject: string
  plantProjectSite?: string
  interventionStartDate: string
  interventionEndDate: string
  geometry: { type: 'Point'; coordinates: [number, number] } | null
  treesPlanted: number
  species: SentSpecies[]
  // Raw CSV cells, so strings, and left out when the cell is missing.
  height?: string
  width?: string
  tag?: string
  metadata: {
    locationName?: string
    personName?: string
    id?: string
    designation?: string
    averageHeight?: string
    averageWidth?: string
    tag?: string
  }
}

const sentRows = (call: MockRequest) => call.body as SentRow[]

const continueToUploadButton = (page: Page) =>
  page.getByRole('button', { name: 'Continue to upload' })
const fileInput = (page: Page) => page.getByLabel('Upload a CSV or Excel file')
const nextStepButton = (page: Page) =>
  page.getByRole('button', { name: 'Continue to next step' })
const editRecordButton = (page: Page, n: number) =>
  page.getByRole('button', { name: `Edit record ${n}` })
const recordHeading = (page: Page, n: number) =>
  page.getByRole('heading', { name: `Record ${n}`, exact: true })

/** The value next to a label in an upload summary box ("Project: ..."). */
const summaryValue = (page: Page, label: string) =>
  page
    .getByText(`${label}:`, { exact: true })
    .locator('xpath=following-sibling::span')

async function openUploadPage(page: Page) {
  await page.goto(UPLOAD_PAGE)
  await expect(
    page.getByRole('heading', { name: 'Select project and site' }),
  ).toBeVisible()
}

/**
 * A site card on step 1. Scoped by card, not by role: the card is a plain
 * div with onClick and no role, tabIndex or selected state, so there is no
 * radio or option to target (#1219). When that is fixed, pick it with
 * getByRole('radio', { name }) and assert aria-checked="true".
 */
const siteCard = (page: Page, siteName: string) =>
  page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByRole('heading', { name: siteName }) })

/** Step 1: pick a site card, or none, then Continue. */
async function chooseSite(page: Page, siteName?: string) {
  if (siteName) await siteCard(page, siteName).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
}

type UploadFile = { name: string; mimeType: string; buffer: Buffer }

/** Step 2: choose a file and go on to the Validate step. */
async function uploadFile(page: Page, file: UploadFile) {
  await fileInput(page).setInputFiles(file)
  await nextStepButton(page).click()
  // The Validate step shows a skeleton for 2s before the records.
  await expect(
    page.getByRole('heading', { name: 'Data validation' }),
  ).toBeVisible()
}

/** Steps 1 to 3 with no site picked, ending on the Validate step. */
async function reachValidation(page: Page, rows: CsvRow[]) {
  await openUploadPage(page)
  await chooseSite(page)
  await uploadFile(page, csvFile('e2e-rows.csv', rows))
}

/**
 * Steps 1 to 4 with no site, ending on the result screen. Waits for the
 * result heading before counting, so a second POST sent while the screen
 * settles is caught, not missed.
 */
async function uploadRows(
  page: Page,
  api: ApiMock,
  rows: CsvRow[],
  resultHeading: string,
) {
  await reachValidation(page, rows)
  await continueToUploadButton(page).click()
  await expect(
    page.getByRole('heading', { name: resultHeading }),
  ).toBeVisible()
  const uploads = api.callsTo('POST', BULK_PATH)
  expect(uploads).toHaveLength(1)
  return sentRows(uploads[0])
}

test.describe('F7. Bulk upload interventions from a CSV', () => {
  test.beforeEach(({ api }) => {
    mockSession(api)
    mockSitesPage(api)
  })

  test.describe('happy path', () => {
    test('an owner uploads two rows to a site from the top bar', async ({
      page,
      api,
    }) => {
      mockInterventionList(api)
      api.post(BULK_PATH, saveAll)

      await page.goto(LIST_PAGE)
      // The sidebar has a "Bulk Upload" entry too. The flow starts from the
      // top bar's, the one next to "New Intervention".
      await topBarButton(page, 'Bulk Upload').click()
      await expect(page).toHaveURL(UPLOAD_PAGE)
      await expect(page.getByText('Uploading to project')).toBeVisible()

      await chooseSite(page, NORTH_SITE.name)
      await expect(page.getByText(`Site: ${NORTH_SITE.name}`)).toBeVisible()
      await uploadFile(
        page,
        csvFile('e2e-two-rows.csv', [SINGLE_ROW, MULTI_ROW]),
      )
      await expect(recordHeading(page, 1)).toBeVisible()
      await expect(recordHeading(page, 2)).toBeVisible()
      await continueToUploadButton(page).click()

      await expect(
        page.getByRole('heading', { name: 'Upload successful' }),
      ).toBeVisible()
      await expect(summaryValue(page, 'Records uploaded')).toHaveText('2')
      await expect(summaryValue(page, 'Site')).toHaveText(NORTH_SITE.name)

      const uploads = api.callsTo('POST', BULK_PATH)
      expect(uploads).toHaveLength(1)
      const [single, multi] = sentRows(uploads[0])
      expect(sentRows(uploads[0])).toHaveLength(2)

      expect(single).toMatchObject({
        type: 'single-tree-registration',
        plantProject: MAIN_PROJECT.uid,
        plantProjectSite: NORTH_SITE.uid,
        // The config runs the browser in UTC, so day-first dates land on
        // midnight UTC.
        interventionStartDate: '2026-03-01T00:00:00.000Z',
        interventionEndDate: '2026-03-02T00:00:00.000Z',
        geometry: { type: 'Point', coordinates: [10.654, 51.123] },
        treesPlanted: 1,
        height: '1.5',
        tag: 'E2E-A',
        metadata: { locationName: 'E2E Hill', id: 'E2E-001', tag: 'E2E-A' },
      })
      expect(single.species).toEqual([
        expect.objectContaining({
          speciesName: 'Quercus robur',
          count: 1,
          isUnknown: true,
        }),
      ])

      expect(multi).toMatchObject({
        type: 'multi-tree-registration',
        plantProject: MAIN_PROJECT.uid,
        plantProjectSite: NORTH_SITE.uid,
        geometry: { type: 'Point', coordinates: [10.655, 51.124] },
        treesPlanted: 10,
      })
      expect(multi.species).toEqual([
        expect.objectContaining({
          speciesName: 'Quercus robur',
          count: 5,
          isUnknown: true,
        }),
        expect.objectContaining({
          speciesName: 'Fagus sylvatica',
          count: 5,
          isUnknown: true,
        }),
      ])

      // The server uses clientId as the intervention uid.
      expect(single.clientId).toMatch(/^inv_[0-9a-f]{24}$/)
      expect(multi.clientId).toMatch(/^inv_[0-9a-f]{24}$/)
      expect(single.clientId).not.toBe(multi.clientId)
    })

    test('with no site picked, the rows are sent without one', async ({
      page,
      api,
    }) => {
      api.post(BULK_PATH, saveAll)

      await openUploadPage(page)
      await chooseSite(page)
      await expect(page.getByRole('button', { name: 'Back' })).toBeVisible()
      await expect(page.getByText(/^Site:/)).toHaveCount(0)
      await uploadFile(page, csvFile('e2e-one-row.csv', [SINGLE_ROW]))
      await continueToUploadButton(page).click()

      await expect(
        page.getByRole('heading', { name: 'Upload successful' }),
      ).toBeVisible()
      const uploads = api.callsTo('POST', BULK_PATH)
      expect(uploads).toHaveLength(1)
      expect(sentRows(uploads[0])[0]).not.toHaveProperty('plantProjectSite')
    })

    test('an owner uploads an .xlsx file with date cells', async ({
      page,
      api,
    }) => {
      // Guards the Excel path in readTable: a read-excel-file upgrade, date
      // cells no longer turned into DD/MM/YYYY (the validator would refuse
      // them), and padded headers no longer trimmed (every cell would be
      // missing). The rows sent must match the CSV test above.
      api.post(BULK_PATH, saveAll)

      await openUploadPage(page)
      await chooseSite(page)
      await uploadFile(page, await xlsxFile('e2e-one-row.xlsx', [SINGLE_ROW]))
      await expect(recordHeading(page, 1)).toBeVisible()
      await continueToUploadButton(page).click()

      await expect(
        page.getByRole('heading', { name: 'Upload successful' }),
      ).toBeVisible()
      const uploads = api.callsTo('POST', BULK_PATH)
      expect(uploads).toHaveLength(1)
      expect(sentRows(uploads[0])).toHaveLength(1)
      const [row] = sentRows(uploads[0])
      expect(row).toMatchObject({
        type: 'single-tree-registration',
        interventionStartDate: '2026-03-01T00:00:00.000Z',
        interventionEndDate: '2026-03-02T00:00:00.000Z',
        geometry: { type: 'Point', coordinates: [10.654, 51.123] },
        treesPlanted: 1,
        height: '1.5',
        tag: 'E2E-A',
        metadata: { locationName: 'E2E Hill', id: 'E2E-001', tag: 'E2E-A' },
      })
      expect(row.species).toEqual([
        expect.objectContaining({ speciesName: 'Quercus robur', count: 1 }),
      ])
    })
  })

  test.describe('validation', () => {
    test('a row with a bad latitude blocks the upload', async ({
      page,
      api,
    }) => {
      await reachValidation(page, [SINGLE_ROW, BAD_LATITUDE_ROW])

      await expect(
        page.getByRole('button', { name: 'Fix 1 errors to continue' }),
      ).toBeDisabled()
      await expect(continueToUploadButton(page)).toHaveCount(0)

      await page.getByRole('button', { name: '1 errors', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Validation errors' })
      await expect(
        dialog.getByText('Latitude must be between -90 and 90'),
      ).toBeVisible()
      // Two buttons are named "Close": the text button and the dialog's X.
      // The X carries data-slot="dialog-close", so the text one is picked by
      // its data-slot.
      await dialog.locator('[data-slot="button"]', { hasText: 'Close' }).click()
      await expect(dialog).toBeHidden()

      await page.getByRole('button', { name: 'Errors (1)' }).click()
      await expect(recordHeading(page, 2)).toBeVisible()
      await expect(recordHeading(page, 1)).toHaveCount(0)

      expect(api.callsTo('POST', BULK_PATH)).toHaveLength(0)
    })

    test('fixing the row inline lets the upload go on', async ({
      page,
      api,
    }) => {
      api.post(BULK_PATH, saveAll)
      await reachValidation(page, [SINGLE_ROW, BAD_LATITUDE_ROW])

      await editRecordButton(page, 2).click()
      // The edit form's labels have no htmlFor, so the field is found by its
      // placeholder. Only record 2 is in edit mode, so it is the only one.
      await page.getByPlaceholder('e.g., 12.9221').fill('51.124')
      await expect(continueToUploadButton(page)).toBeEnabled()
      await continueToUploadButton(page).click()

      await expect(
        page.getByRole('heading', { name: 'Upload successful' }),
      ).toBeVisible()
      const uploads = api.callsTo('POST', BULK_PATH)
      expect(uploads).toHaveLength(1)
      expect(sentRows(uploads[0])).toHaveLength(2)
      expect(sentRows(uploads[0])[1].geometry).toEqual({
        type: 'Point',
        coordinates: [10.655, 51.124],
      })
    })

    test('deleting the bad row uploads the rest', async ({ page, api }) => {
      api.post(BULK_PATH, saveAll)
      await reachValidation(page, [SINGLE_ROW, BAD_LATITUDE_ROW])

      await page.getByRole('button', { name: 'Delete record 2' }).click()
      await expect(recordHeading(page, 2)).toHaveCount(0)
      await continueToUploadButton(page).click()

      await expect(
        page.getByRole('heading', { name: 'Upload successful' }),
      ).toBeVisible()
      await expect(summaryValue(page, 'Records uploaded')).toHaveText('1')
      const uploads = api.callsTo('POST', BULK_PATH)
      expect(uploads).toHaveLength(1)
      expect(sentRows(uploads[0])).toHaveLength(1)
      expect(sentRows(uploads[0])[0].tag).toBe('E2E-A')
    })
  })

  test.describe('file checks', () => {
    test.beforeEach(async ({ page }) => {
      await openUploadPage(page)
      await chooseSite(page)
    })

    test('an old .xls file is refused', async ({ page }) => {
      await fileInput(page).setInputFiles({
        name: 'e2e-rows.xls',
        mimeType: 'application/vnd.ms-excel',
        buffer: Buffer.from('not read'),
      })
      await expect(
        page.getByText(
          'The old .xls format is not supported. Save the file as .xlsx or .csv and try again.',
        ),
      ).toBeVisible()
      await expect(nextStepButton(page)).toHaveCount(0)
    })

    test('a file that is not a spreadsheet is refused', async ({ page }) => {
      await fileInput(page).setInputFiles({
        name: 'e2e-rows.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('not read'),
      })
      await expect(
        page.getByText('Please upload an Excel (.xlsx) or CSV file.'),
      ).toBeVisible()
      await expect(nextStepButton(page)).toHaveCount(0)
    })

    test('a file over 10MB is refused', async ({ page }) => {
      // The flow plan listed this as "shows an error but still continues".
      // The error hides the Continue button, so the user cannot go on.
      await fileInput(page).setInputFiles({
        name: 'e2e-big.csv',
        mimeType: 'text/csv',
        buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 'a'),
      })
      await expect(
        page.getByText('File size must be less than 10MB'),
      ).toBeVisible()
      await expect(nextStepButton(page)).toHaveCount(0)
    })

    test('a file with only headers stays on the upload step', async ({
      page,
    }) => {
      await fileInput(page).setInputFiles(csvFile('e2e-empty.csv', []))
      await nextStepButton(page).click()

      await expect(
        page.getByText(
          'Error occurred while transforming data: That file has no data rows',
        ),
      ).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'Upload your Excel or CSV file' }),
      ).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'Data validation' }),
      ).toHaveCount(0)
    })
  })

  test.describe('going back', () => {
    test('going back from Validate and choosing another file shows and sends only the new rows', async ({
      page,
      api,
    }) => {
      // Guards against stale records: the Validate step keeps its own copy
      // of the rows, so a change that stops it remounting, or that appends
      // to fileData instead of replacing it, would carry the old file over.
      api.post(BULK_PATH, saveAll)
      const newRow: CsvRow = {
        ...SINGLE_ROW,
        TAG: 'E2E-C',
        'LOCATION NAME': 'E2E Meadow',
        ID: 'E2E-003',
      }

      await reachValidation(page, [SINGLE_ROW, MULTI_ROW])
      await expect(recordHeading(page, 2)).toBeVisible()

      // exact: the Validate step's own back arrow has no name, so this is
      // the "Back" in the page's top bar.
      await page.getByRole('button', { name: 'Back', exact: true }).click()
      await expect(
        page.getByRole('heading', { name: 'Upload your Excel or CSV file' }),
      ).toBeVisible()
      await uploadFile(page, csvFile('e2e-new-row.csv', [newRow]))

      await expect(recordHeading(page, 1)).toBeVisible()
      await expect(recordHeading(page, 2)).toHaveCount(0)
      await expect(page.getByText('E2E Meadow')).toBeVisible()
      await expect(page.getByText('E2E Hill')).toHaveCount(0)
      await expect(page.getByText('E2E Valley')).toHaveCount(0)
      await continueToUploadButton(page).click()

      await expect(
        page.getByRole('heading', { name: 'Upload successful' }),
      ).toBeVisible()
      await expect(summaryValue(page, 'Records uploaded')).toHaveText('1')
      const uploads = api.callsTo('POST', BULK_PATH)
      expect(uploads).toHaveLength(1)
      expect(sentRows(uploads[0])).toHaveLength(1)
      expect(sentRows(uploads[0])[0]).toMatchObject({
        tag: 'E2E-C',
        metadata: { locationName: 'E2E Meadow', id: 'E2E-003' },
      })
    })
  })

  test.describe('upload results', () => {
    test('a refused upload shows the reason, and "Retry upload" sends the same rows', async ({
      page,
      api,
    }) => {
      const rowCap =
        'A bulk upload can hold up to 5000 interventions. Split the file and upload the parts.'
      let serverUp = false
      api.post(BULK_PATH, req => (serverUp ? saveAll(req) : fail(400, rowCap)))

      const first = await uploadRows(
        page,
        api,
        [SINGLE_ROW, MULTI_ROW],
        'Upload failed',
      )
      await expect(page.getByText(rowCap)).toBeVisible()

      serverUp = true
      await page.getByRole('button', { name: 'Retry upload' }).click()
      await expect(
        page.getByRole('heading', { name: 'Upload successful' }),
      ).toBeVisible()

      const uploads = api.callsTo('POST', BULK_PATH)
      expect(uploads).toHaveLength(2)
      // The same client ids, so a row the first try saved is not saved twice.
      expect(sentRows(uploads[1]).map(row => row.clientId)).toEqual(
        first.map(row => row.clientId),
      )
    })

    test('a network failure shows "Upload failed", and "Retry upload" saves every row', async ({
      page,
      api,
    }) => {
      // A dropped request is the case retrying exists for: the server may
      // have saved some rows before the connection went. So the retry
      // answers the way the server does then: row 1 collides on its client
      // id and comes back `already_uploaded`, row 2 saves. One row is new,
      // so this is a 200 (`passed: 1`), not the 400 for "nothing saved".
      let dropped = false
      api.post(BULK_PATH, req => {
        if (!dropped) {
          dropped = true
          return networkError()
        }
        const sent = req.body as { clientId: string }[]
        return bulkReply(sent, [
          { uid: sent[0].clientId, error: 'already_uploaded' },
        ])
      })

      const first = await uploadRows(
        page,
        api,
        [SINGLE_ROW, MULTI_ROW],
        'Upload failed',
      )
      // The message customFetch gives a fetch that never got a response.
      await expect(
        page.getByText('Network error - please check your connection'),
      ).toBeVisible()

      await page.getByRole('button', { name: 'Retry upload' }).click()
      await expect(
        page.getByRole('heading', { name: 'Upload successful' }),
      ).toBeVisible()
      // The `already_uploaded` row counts as saved, not as failed.
      await expect(summaryValue(page, 'Records uploaded')).toHaveText('2')

      const uploads = api.callsTo('POST', BULK_PATH)
      expect(uploads).toHaveLength(2)
      // The same client ids, so the server can tell a row it already has.
      expect(sentRows(uploads[1]).map(row => row.clientId)).toEqual(
        first.map(row => row.clientId),
      )
    })

    test('a partial save lists the failed row, and the retry sends only that row', async ({
      page,
      api,
    }) => {
      let tries = 0
      api.post(BULK_PATH, req => {
        tries += 1
        const sent = req.body as { clientId: string }[]
        // First try: the server cannot save row 2. Retry: the row saves.
        // Not `already_uploaded` with `passed: 0`: that error only comes from
        // the one-row fallback, and when no row saves the server answers 400
        // ("No interventions were successfully created"), never 200.
        if (tries > 1) return bulkReply(sent)
        return bulkReply(sent, [
          { uid: sent[sent.length - 1].clientId, error: 'Could not save this row' },
        ])
      })

      const first = await uploadRows(
        page,
        api,
        [SINGLE_ROW, MULTI_ROW],
        'Some rows were not saved',
      )
      await expect(
        page.getByText('1 of 2 rows were saved.', { exact: false }),
      ).toBeVisible()
      // The row is named by the ID from the spreadsheet, not the client id.
      const failedRow = page
        .getByRole('listitem')
        .filter({ hasText: 'E2E-002' })
      await expect(failedRow).toContainText('Could not save this row')

      await page.getByRole('button', { name: 'Retry failed rows' }).click()
      await expect(
        page.getByRole('heading', { name: 'Upload successful' }),
      ).toBeVisible()
      await expect(summaryValue(page, 'Records uploaded')).toHaveText('2')

      const uploads = api.callsTo('POST', BULK_PATH)
      expect(uploads).toHaveLength(2)
      expect(sentRows(uploads[1]).map(row => row.clientId)).toEqual([
        first[1].clientId,
      ])
    })

    test('a retry where some failed rows save again shrinks the list and keeps the running total', async ({
      page,
      api,
    }) => {
      // Guards the two pieces of state the retry carries between tries
      // (UploadSuccess.tsx): the set of rows still to send, which must lose
      // each row that saves, and the "passed" total, which must add each
      // try's saves to the earlier ones rather than start again.
      const thirdRow: CsvRow = {
        ...SINGLE_ROW,
        LATITUDE: '51.125',
        LONGITUDE: '10.656',
        TAG: 'E2E-C',
        'LOCATION NAME': 'E2E Meadow',
        ID: 'E2E-003',
      }
      let tries = 0
      api.post(BULK_PATH, req => {
        tries += 1
        const sent = req.body as { clientId: string }[]
        const failRow = (row: { clientId: string }) => ({
          uid: row.clientId,
          error: 'Could not save this row',
        })
        // Tries 1 and 2: every row after the first one sent fails, so rows 2
        // and 3 fail, then row 2 saves and row 3 fails again. Try 3: row 3
        // saves. Every try saves a row, so each is a 200, as the server
        // answers.
        if (tries < 3) return bulkReply(sent, sent.slice(1).map(failRow))
        return bulkReply(sent)
      })

      const first = await uploadRows(
        page,
        api,
        [SINGLE_ROW, MULTI_ROW, thirdRow],
        'Some rows were not saved',
      )
      await expect(
        page.getByText('1 of 3 rows were saved.', { exact: false }),
      ).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'Not saved (2)' }),
      ).toBeVisible()

      await page.getByRole('button', { name: 'Retry failed rows' }).click()
      await expect.poll(() => api.callsTo('POST', BULK_PATH).length).toBe(2)
      await expect(
        page.getByText('2 of 3 rows were saved.', { exact: false }),
      ).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'Not saved (1)' }),
      ).toBeVisible()
      await expect(
        page.getByRole('listitem').filter({ hasText: 'E2E-003' }),
      ).toContainText('Could not save this row')
      await expect(
        page.getByRole('listitem').filter({ hasText: 'E2E-002' }),
      ).toHaveCount(0)

      await page.getByRole('button', { name: 'Retry failed rows' }).click()
      await expect(
        page.getByRole('heading', { name: 'Upload successful' }),
      ).toBeVisible()
      await expect(summaryValue(page, 'Records uploaded')).toHaveText('3')

      const uploads = api.callsTo('POST', BULK_PATH)
      expect(uploads).toHaveLength(3)
      const ids = (n: number) => sentRows(uploads[n]).map(row => row.clientId)
      expect(ids(1)).toEqual([first[1].clientId, first[2].clientId])
      expect(ids(2)).toEqual([first[2].clientId])
    })
  })

  test('sites that fail to load can be loaded again', async ({ page, api }) => {
    // A flag, not a call count: in dev, StrictMode loads the sites twice.
    let sitesUp = false
    api.get(SITES_PATH, () => (sitesUp ? ok([NORTH_SITE]) : fail(500)))

    await page.goto(UPLOAD_PAGE)
    await expect(
      page.getByText('Failed to load sites. Please try again.'),
    ).toBeVisible()

    sitesUp = true
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(
      page.getByRole('heading', { name: NORTH_SITE.name }),
    ).toBeVisible()
    await expect(
      page.getByText('Failed to load sites. Please try again.'),
    ).toHaveCount(0)
  })

  test.describe('known bugs', () => {
    test('"Go to interventions" opens the project\'s list', async ({
      page,
      api,
    }) => {
      api.post(BULK_PATH, saveAll)
      mockInterventionList(api)

      await uploadRows(page, api, [SINGLE_ROW], 'Upload successful')

      // test.fail() marks this test as an expected failure.
      // Once issue #1213 is fixed, remove test.fail().
      test.fail(
        true,
        '#1213: the link is built from selectedProject.uid, which is never set',
      )
      await page.getByRole('button', { name: 'Go to interventions' }).click()
      await expect(page).toHaveURL(LIST_PAGE)
    })

    test('the summary names the project', async ({ page, api }) => {
      api.post(BULK_PATH, saveAll)

      await uploadRows(page, api, [SINGLE_ROW], 'Upload successful')
      await expect(summaryValue(page, 'Records uploaded')).toHaveText('1')

      // Once issue #1213 is fixed, remove test.fail().
      test.fail(
        true,
        '#1213: the page reads projectName, but the store project has name',
      )
      await expect(summaryValue(page, 'Project')).toHaveText(MAIN_PROJECT.name)
    })

    test('the plant diameter is sent as width', async ({ page, api }) => {
      api.post(BULK_PATH, saveAll)

      const [row] = await uploadRows(
        page,
        api,
        [{ ...SINGLE_ROW, 'AVERAGE PLANT DIAMETER': '2' }],
        'Upload successful',
      )
      expect(row.height).toBe('1.5')

      // Once issue #1216 is fixed, remove test.fail().
      test.fail(
        true,
        '#1216: the upload reads AVERAGE PLANT WIDTH, the template has DIAMETER',
      )
      expect(row.width).toBe('2')
      expect(row.metadata.averageWidth).toBe('2')
    })

    test('a Multi row with one species sends its tree count as a number', async ({
      page,
      api,
    }) => {
      // The CSV gives strings. With one species, `parseSpeciesData` keeps the
      // raw "10" as the count, and the total `0 + "10"` becomes "010"
      // (DataValidation.tsx). Two or more species go through Math.floor and
      // come out as numbers.
      api.post(BULK_PATH, saveAll)

      const [row] = await uploadRows(
        page,
        api,
        [{ ...MULTI_ROW, SPECIES: 'Quercus robur' }],
        'Upload successful',
      )

      // Once issue #1218 is fixed, remove test.fail().
      test.fail(true, '#1218: one species sends treesPlanted as "010"')
      expect(row.treesPlanted).toBe(10)
      expect(row.species).toEqual([
        expect.objectContaining({ speciesName: 'Quercus robur', count: 10 }),
      ])
    })
  })
})
