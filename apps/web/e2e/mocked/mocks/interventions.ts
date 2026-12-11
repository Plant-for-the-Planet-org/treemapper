import { ok } from '../helpers/envelope'
import type { ApiMock, MockRequest } from '../api-mock'
import { MAIN_PROJECT, USER } from './session'
import { NORTH_SITE, PROJECT_SITES, SOUTH_SITE, square } from './sites'

// Made up on purpose. Never paste real API responses here: the repo is public.

/** What `GET projects/<uid>/sites` returns: the form only reads uid and name. */
export const SITES = [
  { uid: 'site_e2e_north', name: 'E2E North Plot' },
  { uid: 'site_e2e_south', name: 'E2E South Plot' },
]

/**
 * What `GET scientific-species/search` returns: a plain array, not wrapped
 * (`searchSpecies` in apps/server/src/species/services/scientific-species.service.ts).
 */
export const SPECIES = [
  {
    id: 101,
    uid: 'ssp_e2e_quercus',
    scientificName: 'Quercus robur',
    commonName: 'English oak',
    description: null,
  },
  {
    id: 102,
    uid: 'ssp_e2e_quercus_petraea',
    scientificName: 'Quercus petraea',
    commonName: 'Sessile oak',
    description: null,
  },
]

/**
 * The new intervention form's loads for any project: the site list and the
 * species search. The search answers by name, so a test that types a name
 * with no match gets an empty list, like the server.
 */
export function mockNewInterventionPage(api: ApiMock) {
  api
    .get(/^projects\/[^/]+\/sites$/, ok(SITES))
    .get('scientific-species/search', ({ url }) => {
      // The server trims the term before matching (scientific-species.service).
      const name = (url.searchParams.get('name') ?? '').trim().toLowerCase()
      // A blank term (the form sends a lone space) is not searched: the
      // service answers this object, not a list, still with statusCode 200.
      if (!name) {
        return ok({
          success: false,
          message: 'Search term cannot be empty',
          data: [],
          count: 0,
        })
      }
      return ok(
        SPECIES.filter(s => s.scientificName.toLowerCase().includes(name)),
      )
    })
}

/** A site as a list row embeds it (`getProjectInterventions`, `site`). */
function embeddedSite(site: (typeof PROJECT_SITES)[number]) {
  return {
    id: site.id,
    uid: site.uid,
    name: site.name,
    status: site.status,
    location: null,
    originalGeometry: site.originalGeometry,
    createdAt: site.createdAt,
    updatedAt: site.updatedAt,
  }
}

/** One species line of an intervention, as the list sends it. */
function speciesLine(
  uid: string,
  species: (typeof SPECIES)[number],
  count: number,
) {
  return {
    uid,
    scientificSpeciesId: species.id,
    speciesName: species.scientificName,
    isUnknown: false,
    count,
  }
}

/** A sample tree with no measurement records. */
function sampleTree(id: number, hid: string, lng: number, lat: number) {
  const point = { type: 'Point', coordinates: [lng, lat] }
  return {
    id,
    uid: `tree_e2e_${id}`,
    hid,
    interventionSpeciesId: 1,
    speciesName: SPECIES[0].scientificName,
    tag: null,
    treeType: 'sample',
    location: point,
    originalGeometry: point,
    altitude: null,
    latitude: lat,
    longitude: lng,
    height: 1.5,
    width: 4,
    currentHealthScore: null,
    status: 'alive',
    statusReason: null,
    plantingDate: '2026-04-10T00:00:00.000Z',
    lastMeasurementDate: null,
    nextMeasurementDate: null,
    migratedTree: false,
    image: null,
    flag: false,
    createdAt: '2026-04-10T00:00:00.000Z',
    updatedAt: '2026-04-10T00:00:00.000Z',
    records: [],
  }
}

export type InterventionRow = ReturnType<typeof interventionRow>

/**
 * One row of `GET interventions/projects/<uid>` (`getProjectInterventions`
 * in apps/server/src/interventions/interventions.service.ts), made up and
 * small. Only the fields a test cares about are arguments.
 */
export function interventionRow(fields: {
  id: number
  hid: string
  type: string
  treeCount: number
  startDate: string
  site?: (typeof PROJECT_SITES)[number]
  species?: ReturnType<typeof speciesLine>[]
  trees?: ReturnType<typeof sampleTree>[]
  description?: string
}) {
  return {
    id: fields.id,
    uid: `intv_e2e_${fields.id}`,
    hid: fields.hid,
    type: fields.type,
    status: 'active',
    captureMode: 'off-site',
    captureStatus: 'complete',
    registrationDate: fields.startDate,
    interventionStartDate: fields.startDate,
    interventionEndDate: fields.startDate,
    location: null,
    area: null,
    originalGeometry: square(10.6, 51.2, 0.001),
    treeCount: fields.treeCount,
    sampleTreeCount: fields.trees?.length ?? 0,
    description: fields.description ?? '',
    image: '',
    isPrivate: false,
    flag: false,
    flagReason: null,
    hasRecords: false,
    species: fields.species ?? [],
    trees: fields.trees ?? [],
    createdAt: fields.startDate,
    updatedAt: fields.startDate,
    user: { uid: USER.uid, name: USER.name, image: null },
    site: fields.site ? embeddedSite(fields.site) : undefined,
  }
}

// Three interventions, newest first, as the server sorts them by default.
// The two multi tree ones share a type so a bulk edit can take both; the
// single tree one has no site.
export const OAK_GROVE = interventionRow({
  id: 11,
  hid: 'E2E1001',
  type: 'multi-tree-registration',
  treeCount: 120,
  startDate: '2026-05-20T00:00:00.000Z',
  site: NORTH_SITE,
  species: [
    speciesLine('isp_e2e_1', SPECIES[0], 80),
    speciesLine('isp_e2e_2', SPECIES[1], 40),
  ],
  trees: [
    sampleTree(1, 'E2ET001', 10.6005, 51.2005),
    sampleTree(2, 'E2ET002', 10.6006, 51.2006),
  ],
  description: 'Made-up planting for E2E tests.',
})

export const HEDGE_ROW = interventionRow({
  id: 12,
  hid: 'E2E1002',
  type: 'multi-tree-registration',
  treeCount: 30,
  startDate: '2026-04-15T00:00:00.000Z',
  site: SOUTH_SITE,
  species: [speciesLine('isp_e2e_3', SPECIES[1], 30)],
})

export const LONE_OAK = interventionRow({
  id: 13,
  hid: 'E2E1003',
  type: 'single-tree-registration',
  treeCount: 1,
  startDate: '2026-03-02T00:00:00.000Z',
  species: [speciesLine('isp_e2e_4', SPECIES[0], 1)],
})

export const INTERVENTIONS = [OAK_GROVE, HEDGE_ROW, LONE_OAK]

/**
 * The list reply for `rows`, filtered and paged the way the server does it
 * for the parameters these tests use (type, site, HID search, uid), so the
 * page shows what a filter would really return.
 */
export function interventionListReply(rows: InterventionRow[]) {
  return ({ url }: MockRequest) => {
    const q = url.searchParams
    const page = Number(q.get('page') ?? 1)
    const limit = Number(q.get('limit') ?? 20)
    const matching = rows.filter(
      row =>
        (!q.has('type') || row.type === q.get('type')) &&
        (!q.has('projectSiteId') ||
          String(row.site?.id) === q.get('projectSiteId')) &&
        (!q.has('searchHid') || row.hid.includes(q.get('searchHid')!)) &&
        (!q.has('uid') || row.uid === q.get('uid')),
    )
    return ok({
      intervention: matching.slice((page - 1) * limit, page * limit),
      pagination: {
        total: matching.length,
        page,
        limit,
        totalPages: Math.ceil(matching.length / limit),
      },
    })
  }
}

/**
 * The interventions page of the main project: the list (default: the three
 * above) and the site list the site filter reads. The filter keys on the
 * site's numeric `id`, so this uses the full site rows, not `SITES`.
 * Owners and admins also load the recorder filter; it is empty here, so the
 * filter does not show.
 */
export function mockInterventionsPage(
  api: ApiMock,
  rows: InterventionRow[] = INTERVENTIONS,
) {
  api
    .get(
      `interventions/projects/${MAIN_PROJECT.uid}`,
      interventionListReply(rows),
    )
    .get(`projects/${MAIN_PROJECT.uid}/sites`, ok(PROJECT_SITES))
    .get(`interventions/projects/${MAIN_PROJECT.uid}/recorders`, ok([]))
}

/**
 * The interventions list page for any project, with no interventions. Only
 * enough to reach the top bar's "New Intervention" button and to come back.
 */
export function mockInterventionList(api: ApiMock) {
  api
    .get(
      /^interventions\/projects\/[^/]+$/,
      ok({
        intervention: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
      }),
    )
    .get(/^projects\/[^/]+\/sites$/, ok(SITES))
    .get(/^interventions\/projects\/[^/]+\/recorders$/, ok([]))
}
