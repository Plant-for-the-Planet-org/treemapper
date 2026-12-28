import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { projectMember, site } from '../database/schema';
import { CreateSiteDto } from './dto/site.dto';
import { SiteService } from './sites.service';

// A site drawn offline is sent under the id the phone gave it. A phone that got no
// answer sends it again, and that must not make a second site.

const clientId = `site_${'0a'.repeat(12)}`;
const location = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
const dto = { name: 'North', location, clientId } as any;
const limited = { projectId: 1, userId: 2, role: 'contributor', siteAccess: 'limited_access', restrictedSites: [] } as any;

/** `taken`: the id exists. `inProject`: what is found under it in this project. */
const setup = ({ taken = false, inProject = [] as object[] } = {}) => {
  const changed: unknown[] = [];
  const rows = (result: object[]) => {
    const step: any = Object.assign(Promise.resolve(result), {
      limit: () => step, returning: () => step, onConflictDoNothing: () => step, where: () => step,
    });
    return step;
  };
  const db: any = {
    select: () => ({ from: (table: unknown) => rows(table === site ? inProject : [{ uid: 'proj_1' }]) }),
    insert: () => ({ values: (row: object) => rows(taken ? [] : [{ id: 7, ...row }]) }),
    update: (table: unknown) => ({ set: () => { changed.push(table); return rows([]); } }),
    transaction: (work: (tx: any) => unknown) => work(db),
  };
  const service: any = Object.create(SiteService.prototype);
  const audit = jest.fn();
  Object.assign(service, { drizzleService: { db }, auditService: { log: audit } });
  service.isTtcSyncAllowed = async () => false;
  service.invalidateMemberSiteCache = jest.fn();
  return { service, audit, changed };
};

it('saves a site under the id from the phone', async () => {
  const { service, audit } = setup();
  await expect(service.createSite({ ...limited, role: 'admin' }, dto)).resolves.toMatchObject({ uid: clientId });
  expect(audit).toHaveBeenCalledTimes(1);
});

it('still makes an id for the web', async () => {
  const { service } = setup();
  const saved = await service.createSite({ ...limited, role: 'admin' }, { name: 'North', location });
  expect(saved.uid).toMatch(/^site_/);
});

it('answers a repeat with the saved site and does nothing else', async () => {
  const { service, audit, changed } = setup({ taken: true, inProject: [{ id: 7, uid: clientId }] });
  await expect(service.createSite(limited, dto)).resolves.toMatchObject({ id: 7, uid: clientId });
  expect(audit).not.toHaveBeenCalled();
  expect(changed).toEqual([]);
});

it('does not hand out a site of another project', async () => {
  const { service } = setup({ taken: true });
  await expect(service.createSite(limited, dto)).rejects.toMatchObject({ status: 409 });
});

it('gives a member with chosen sites access to the one they made', async () => {
  const { service, changed } = setup();
  await service.createSite(limited, dto);
  expect(changed).toEqual([projectMember]);
});

it.each([[clientId, 0], [undefined, 0], ['site_1', 1], ['proj_' + '0a'.repeat(12), 1]])('checks the id %s', async (id, count) => {
  const errors = await validate(plainToInstance(CreateSiteDto, { name: 'North', location, clientId: id }));
  expect(errors.filter((e) => e.property === 'clientId')).toHaveLength(count);
});
