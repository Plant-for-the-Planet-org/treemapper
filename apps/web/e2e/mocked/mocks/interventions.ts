import { ok } from '../helpers/envelope';
import type { ApiMock } from '../api-mock';

// Made up on purpose. Never paste real API responses here: the repo is public.

/** What `GET projects/<uid>/sites` returns: the form only reads uid and name. */
export const SITES = [
  { uid: 'site_e2e_north', name: 'E2E North Plot' },
  { uid: 'site_e2e_south', name: 'E2E South Plot' },
];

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
];

/**
 * The new intervention form's loads for any project: the site list and the
 * species search. The search answers by name, so a test that types a name
 * with no match gets an empty list, like the server.
 */
export function mockNewInterventionPage(api: ApiMock) {
  api
    .get(/^projects\/[^/]+\/sites$/, ok(SITES))
    .get('scientific-species/search', ({ url }) => {
      const name = (url.searchParams.get('name') ?? '').toLowerCase();
      return ok(SPECIES.filter(s => s.scientificName.toLowerCase().includes(name)));
    });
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
      })
    )
    .get(/^projects\/[^/]+\/sites$/, ok(SITES));
}
