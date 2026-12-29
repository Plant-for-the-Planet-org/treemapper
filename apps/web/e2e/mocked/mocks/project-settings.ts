import type { ProjectWithUserRoleI } from '@shared-core/types/interface.app'
import type { ApiMock } from '../api-mock'

import { fail, ok } from '../helpers/envelope'
import { MAIN_PROJECT, SECOND_PROJECT } from './session'
import { TINY_PNG, UPLOADED_FILE_NAME } from './uploads'

// The Country and Purpose selects list only some values (11 alpha-3 codes,
// five purposes). The page empties a select whose loaded value is not in its
// list, and the next save then sends `null` for it, clearing what the server
// held (#1206). MAIN_PROJECT's 'DE' and 'trees' are in neither list, so a test
// that checks a save body loads this project instead.
export const LISTED_VALUES_PROJECT: ProjectWithUserRoleI = {
  ...MAIN_PROJECT,
  country: 'DEU',
  purpose: 'restoration',
}

// `POST projects/<uid>/images` after TINY_PNG is uploaded. The server returns
// the whole `image` row; the page reads only these fields.
export const UPLOADED_PROJECT_IMAGE = {
  uid: 'img_e2e_cover',
  filename: UPLOADED_FILE_NAME,
  originalName: TINY_PNG.name,
  mimeType: TINY_PNG.mimeType,
}

// A made-up project API key. The server shows the full key only once, in the
// reply to `POST projects/<uid>/api-key`; after that only its prefix.
export const NEW_API_KEY = 'tm_e2eFakeKeyNotARealProjectKey000000'

// `GET projects/<uid>/api-key` when the project has no key yet.
export const NO_API_KEY = {
  exists: false,
  keyPrefix: null,
  lastUsedAt: null,
  createdAt: null,
}

// `GET projects/<uid>/api-key` once NEW_API_KEY has been generated.
export const EXISTING_API_KEY = {
  exists: true,
  keyPrefix: NEW_API_KEY.slice(0, 12),
  lastUsedAt: null,
  createdAt: '2026-03-01T00:00:00Z',
}

// `POST projects/<uid>/api-key`: the only reply that carries the full key.
export const GENERATED_API_KEY = {
  apiKey: NEW_API_KEY,
  keyPrefix: EXISTING_API_KEY.keyPrefix,
  createdAt: EXISTING_API_KEY.createdAt,
}

interface SettingsPageOptions {
  /**
   * The projects `GET projects/<uid>` knows. Any other uid gets a 404, the
   * answer for a project that does not exist or is not yours. Default: the
   * main and second projects.
   */
  projects?: ProjectWithUserRoleI[]
}

// The settings page's own loads, for any project. The General tab reads the
// project and its images; the project body is the same shape as the list
// entry, and the page only copies the fields it shows. Only the features tab
// asks for the api key, and the default is the server's "no key yet" reply.
export function mockSettingsPage(
  api: ApiMock,
  { projects = [MAIN_PROJECT, SECOND_PROJECT] }: SettingsPageOptions = {},
) {
  api
    .get(/^projects\/[^/]+$/, ({ path }) => {
      const uid = path.split('/')[1]
      const project = projects.find(p => p.uid === uid)
      return project ? ok(project) : fail(404, 'Project not found')
    })
    .get(/^projects\/[^/]+\/images$/, ok([]))
    .get(/^projects\/[^/]+\/api-key$/, ok(NO_API_KEY))
}
