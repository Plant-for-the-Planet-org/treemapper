import { site, intervention } from '../database/schema';
import { MobileService } from './mobile.service';

// A sample tree names only the record it belongs to, so the site limit of the
// member has to be read from that record.

const open = new Error('past the checks');

const setup = (parent: object) => {
  const db: any = {
    select: () => ({
      from: (table: unknown) => ({
        where: () => ({
          limit: async () => {
            if (table === intervention) return [{ id: 1, uid: 'inv_1', projectId: 1, deletedAt: null, ...parent }];
            if (table === site) return [{ uid: 'site_b' }];
            return [];
          },
        }),
      }),
    }),
    transaction: async () => { throw open; },
  };
  const service = new MobileService({ db } as any, {} as any, {} as any, {} as any);
  for (const level of ['log', 'error', 'warn'] as const) {
    jest.spyOn((service as any).logger, level).mockImplementation(() => undefined);
  }
  return (membership: object) =>
    service.createNewInterventionMobile(
      { type: 'sample-tree-registration', parent: 'inv_1', species: [], geometry: { type: 'Point', coordinates: [11, 48] }, interventionStartDate: '2026-12-01T00:00:00Z' } as any,
      { projectId: 1, userId: 2, role: 'contributor', ...membership } as any,
    );
};

const onlySiteA = { siteAccess: 'limited_access', restrictedSites: ['site_a'] };
const onlySiteB = { siteAccess: 'limited_access', restrictedSites: ['site_b'] };

it('refuses a sample tree on a record in a site the member may not use', async () => {
  await expect(setup({ siteId: 7 })(onlySiteA)).rejects.toMatchObject({ status: 403 });
});

it('refuses a sample tree on a deleted record', async () => {
  await expect(setup({ siteId: 7, deletedAt: new Date() })({ siteAccess: 'all_sites' })).rejects.toMatchObject({ status: 404 });
});

it.each([
  ['a member of that site', { siteId: 7 }, onlySiteB],
  ['a member of all sites', { siteId: 7 }, { siteAccess: 'all_sites' }],
  ['a limited member, on a record without a site', { siteId: null }, onlySiteA],
])('lets %s add one', async (_who, parent, membership) => {
  const refused = await setup(parent)(membership).then(() => null, (error) => error);
  expect(refused?.status).not.toBe(403);
  expect(refused?.status).not.toBe(404);
});
