import type { ApiMock } from '../api-mock'

import { ok } from '../helpers/envelope'

// Made up on purpose. Never paste real API responses here: the repo is public.

// One known species in use on an intervention, from `knownSpecies`
// (`KnownSpeciesResponse` in project-species.service.ts).
export const KNOWN_OAK = {
  scientificSpeciesId: 9001,
  scientificName: 'Quercus e2e',
  commonName: 'E2E Oak',
  speciesName: 'Quercus e2e',
  image: null,
  isInProjectSpecies: true,
  isFavourite: false,
  projectSpeciesNotes: null,
  interventionUsageCount: 1,
  totalSpecimenCount: 10,
  interventionIds: [1],
  createdAt: '2026-03-01T00:00:00Z',
  updatedAt: '2026-03-01T00:00:00Z',
}

// One species a field worker typed by hand, waiting to be identified, from
// `unknownSpecies` (`UnknownSpeciesResponse`).
export const UNKNOWN_SHRUB = {
  uid: 'isp_e2e_unknown',
  speciesName: 'E2E Mystery Shrub',
  commonName: null,
  interventionId: 1,
  interventionUid: 'intv_e2e_unknown',
  interventionHid: 'E2EUNK',
  speciesCount: 4,
  image: null,
  createdAt: '2026-03-01T00:00:00Z',
  updatedAt: '2026-03-01T00:00:00Z',
}

// The species page's load for any project: `GET project-species/<uid>`.
export function mockSpeciesPage(api: ApiMock) {
  api.get(
    /^project-species\/[^/]+$/,
    ok({
      knownSpecies: [KNOWN_OAK],
      unknownSpecies: [UNKNOWN_SHRUB],
      summary: {
        totalKnownSpecies: 1,
        totalUnknownSpecies: 1,
        totalProjectSpecies: 1,
        totalUsedInInterventions: 1,
        totalSpecimenCount: 14,
      },
    }),
  )
}
