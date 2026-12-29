import { MobileService } from './mobile.service';

// A fault of ours may never look like a refused record or a finished upload: the
// phone would park the record, or forget a photo that nobody attached.

const setup = (db: object) => {
  const service = new MobileService(
    { db } as any, {} as any, {} as any, { assertCanWriteRecord: async () => undefined } as any,
  );
  jest.spyOn((service as any).logger, 'error').mockImplementation(() => undefined);
  return service;
};
const bug = () => { throw new TypeError('x is not a function'); };
const membership = { projectId: 1, userId: 2, role: 'owner' } as any;
const record = {
  type: 'multi-tree-registration', clientId: 'a', measurements: {},
  geometry: { type: 'Point', coordinates: [11, 48] },
  interventionStartDate: '2026-12-01T00:00:00Z', interventionEndDate: '2026-12-01T00:00:00Z',
};

beforeAll(() => { jest.spyOn(require('@nestjs/common').Logger.prototype, 'error').mockImplementation(() => undefined); });
afterAll(() => { jest.restoreAllMocks(); });

it('keeps the photo in the queue', async () => {
  await expect(setup({ select: bug }).updateInterventionImage({ treeUid: 't', filename: 'a.jpg' }, { id: 1 } as any))
    .rejects.toMatchObject({ status: 500 });
});

it('keeps the visit in the queue', async () => {
  await expect(setup({ select: bug }).doRemeasurement({ tree: 't', type: 'measurement', height: 2 } as any, 1))
    .rejects.toMatchObject({ status: 500 });
});

it('does not save a record without its species when they cannot be read', async () => {
  const saved = jest.fn();
  const service = setup({ select: bug, transaction: saved });
  const dto = { ...record, plantedSpecies: [{ scientificSpecies: 's1', treeCount: 3 }] };
  await expect(service.createNewInterventionMobile(dto, membership)).rejects.toMatchObject({ status: 500 });
  expect(saved).not.toHaveBeenCalled();
});

it('still refuses a record that is wrong itself', async () => {
  const rows = Object.assign(Promise.resolve([]), { limit: async () => [] });
  const service = setup({ select: () => ({ from: () => ({ where: () => rows }) }), transaction: async () => new Date('x').toISOString() });
  await expect(service.createNewInterventionMobile({ ...record, geometry: { type: 'Point', coordinates: [11, 480] } }, membership))
    .rejects.toMatchObject({ status: 400 });
  await expect(service.createNewInterventionMobile({ ...record, interventionStartDate: 'x' }, membership))
    .rejects.toMatchObject({ status: 400 });
});
