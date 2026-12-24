import { PgDialect } from 'drizzle-orm/pg-core';
import { InterventionsService } from '../interventions/interventions.service';
import { MobileService } from './mobile.service';
import { intervention, interventionSpecies, project, treeRecord } from '../database/schema';

// A tree planted today is often dated ahead of the server: the web writes local
// noon, and in Manila at seven in the morning the day on the phone is already
// tomorrow. The database refuses a first record that is ahead of its clock, and
// that clock stands still while a transaction runs, so a `new Date()` taken
// inside one is too late by a few milliseconds. Only the database can cap it.

const PLANTED = '2026-12-13T12:00:00.000Z';
const point = { type: 'Point', coordinates: [121, 14] };
const membership = { projectId: 1, userId: 2, role: 'contributor', siteAccess: 'all_sites' } as any;
const species = [{ speciesName: 'Oak', isUnknown: true, count: 1 }];

const setup = (stored: [unknown, object][] = []) => {
  const records: any[] = [];
  const rows = new Map<unknown, object[]>([
    [project, [{ approvalBoardEnabled: false, approvalSettings: null }]],
    ...stored.map(([table, row]): [unknown, object[]] => [table, [row]]),
  ]);
  // Every step of a query answers the same rows, whichever comes last.
  const query = (result: object[]): any => {
    const step = () => query(result);
    return Object.assign(Promise.resolve(result), {
      where: step, limit: step, for: step, returning: step, onConflictDoNothing: step,
    });
  };
  const db: any = {
    select: () => ({ from: (table: unknown) => query(rows.get(table) ?? []) }),
    insert: (table: unknown) => ({
      values: (values: any) => {
        const added = [values].flat();
        if (table === treeRecord) records.push(...added);
        return query(added.map((row, index) => ({ ...row, id: index + 1 })));
      },
    }),
    update: () => ({ set: () => query([{}]) }),
    transaction: (work: (tx: any) => unknown) => work(db),
  };
  const mobile = new MobileService({ db } as any, {} as any, {} as any, {} as any, {} as any);
  jest.spyOn((mobile as any).logger, 'log').mockImplementation(() => undefined);
  // The planned route reads the record back at the end, which this fake cannot.
  jest.spyOn((mobile as any).logger, 'error').mockImplementation(() => undefined);
  return { records, mobile, web: new InterventionsService({ db } as any, { log: jest.fn() } as any) };
};

const fromPhone = (type: string) => ({
  type, parent: 'inv_parent', geometry: point, measurements: { height: 1, width: 2 },
  interventionStartDate: PLANTED, interventionEndDate: PLANTED,
});

const plan = {
  id: 1, uid: 'inv_parent', projectId: 1, type: 'single-tree-registration', status: 'planning', siteUid: null,
};

type Setup = ReturnType<typeof setup>;

it.each<[string, (to: Setup) => Promise<unknown>]>([
  ['a single tree from the phone', ({ mobile }) =>
    mobile.createNewInterventionMobile(fromPhone('single-tree-registration'), membership)],
  ['a sample tree from the phone', ({ mobile }) =>
    mobile.createNewInterventionMobile(fromPhone('sample-tree-registration'), membership)],
  ['a planned tree from the phone', ({ mobile }) =>
    mobile.recordPlannedIntervention('inv_parent', { geometry: point, plantingDate: PLANTED } as any, membership)],
  ['a single tree from the web form', ({ web }) =>
    web.createNewInterventionWeb({ ...fromPhone('single-tree-registration'), species } as any, membership)],
  ['a single tree from a bulk upload', ({ web }) =>
    web.bulkInterventionUpload([{ ...fromPhone('single-tree-registration'), species }] as any, membership)],
])('lets the database cap the first record of %s', async (_, send) => {
  const to = setup([[intervention, plan], [interventionSpecies, { id: 1, speciesName: 'Oak', isUnknown: true }]]);
  await send(to);
  expect(to.records).toHaveLength(1);
  expect(new PgDialect().sqlToQuery(to.records[0].recordedAt)).toMatchObject({
    sql: 'LEAST($1::timestamptz, now())',
    params: [PLANTED],
  });
});
