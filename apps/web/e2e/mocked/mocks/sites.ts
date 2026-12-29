import { ok } from '../helpers/envelope';
import type { ApiMock } from '../api-mock';
import { MAIN_PROJECT, USER } from './session';

// Made up on purpose. Never paste real API responses here: the repo is public.

/**
 * A made-up square polygon `size` degrees wide, south-west corner at
 * (lng, lat). GeoJSON order: longitude first.
 */
export function square(lng: number, lat: number, size: number) {
  return {
    type: 'Polygon' as const,
    coordinates: [
      [
        [lng, lat],
        [lng + size, lat],
        [lng + size, lat + size],
        [lng, lat + size],
        [lng, lat],
      ],
    ],
  };
}

/** A geometry as the server stores it in `originalGeometry`. */
function featureCollection(geometry: object) {
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry }],
  };
}

/** The test user as a site creator and as a site member avatar. */
const CREATED_BY = { uid: USER.uid, name: USER.name, email: USER.email };
const OWNER_AVATAR = {
  uid: USER.uid,
  displayName: USER.name,
  image: null,
  role: 'owner',
};

/**
 * One row of `GET projects/<uid>/sites` for an owner or admin
 * (`getAllSitesByProject` plus `addMemberInfoToSites` in
 * apps/server/src/sites/sites.service.ts). The page reads `createdBy.name`.
 */
function siteRow(fields: {
  id: number;
  uid: string;
  name: string;
  description: string;
  status: string;
  geometry: object;
  createdAt: string;
}) {
  return {
    id: fields.id,
    uid: fields.uid,
    name: fields.name,
    description: fields.description,
    status: fields.status,
    originalGeometry: featureCollection(fields.geometry),
    remoteId: null,
    remoteSyncStatus: null,
    metadata: null,
    createdAt: fields.createdAt,
    updatedAt: fields.createdAt,
    createdBy: CREATED_BY,
    members: { totalCount: 1, avatars: [OWNER_AVATAR], hasMore: false },
  };
}

// Three sites whose order differs by date and by area, so a sort test can
// tell the two apart. Newest first: East, South, North. Largest first:
// South (~78 ha), East (~20 ha), North (~3 ha). Coordinates are in Germany,
// away from any real project.
//
// Each description is one sentence on purpose: the page cuts a description
// down to its first two sentences, and edits send that cut text back.
export const NORTH_SITE = siteRow({
  id: 1,
  uid: 'site_e2e_north',
  name: 'E2E North Plot',
  description: 'A made-up plot for E2E tests.',
  status: 'planting',
  geometry: square(10.6, 51.2, 0.002),
  createdAt: '2026-03-01T00:00:00.000Z',
});

export const SOUTH_SITE = siteRow({
  id: 2,
  uid: 'site_e2e_south',
  name: 'E2E South Plot',
  description: 'Another made-up plot.',
  status: 'barren',
  geometry: square(10.6, 51.0, 0.01),
  createdAt: '2026-04-01T00:00:00.000Z',
});

export const EAST_SITE = siteRow({
  id: 3,
  uid: 'site_e2e_east',
  name: 'E2E East Plot',
  description: 'A third made-up plot.',
  status: 'planted',
  geometry: square(10.8, 51.1, 0.005),
  createdAt: '2026-05-01T00:00:00.000Z',
});

/** In the order the server sends them. The page selects the first one. */
export const PROJECT_SITES = [NORTH_SITE, SOUTH_SITE, EAST_SITE];

/**
 * One entry of `GET projects/<uid>/sites/<siteUid>/members`
 * (`getSiteMembers` in sites.service.ts). Owners and admins always have
 * access; the modal shows no button for them.
 */
export const SITE_OWNER = {
  id: 1,
  uid: USER.uid,
  name: USER.name,
  email: USER.email,
  avatar: '',
  role: 'owner',
  hasAccess: true,
};

export const SITE_CONTRIBUTOR = {
  id: 2,
  uid: 'usr_e2e_bea',
  name: 'Bea Contributor',
  email: 'bea@example.com',
  avatar: '',
  role: 'contributor',
  hasAccess: false,
};

/**
 * The members reply. The controller returns `{ statusCode, data }` with no
 * `message`, so the ResponseInterceptor wraps it again, and the page reads
 * `data.data`.
 */
export function siteMembersReply(members: object[]) {
  return ok({ statusCode: 200, data: members });
}

/** The sites list page for the main project, with `sites` (default: all three). */
export function mockSitesPage(api: ApiMock, sites: object[] = PROJECT_SITES) {
  api.get(`projects/${MAIN_PROJECT.uid}/sites`, ok(sites));
}
