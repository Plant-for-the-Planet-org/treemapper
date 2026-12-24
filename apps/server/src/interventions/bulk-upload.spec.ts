import { InterventionsService } from './interventions.service';
import { intervention, interventionSpecies, tree, treeRecord } from '../database/schema/index';

// Bulk upload: every row is saved whole (record, species, tree, measurement) or
// named as failed, and a repeated upload saves nothing twice.

const membership = { projectId: 1, userId: 2 } as any;

const row = (clientId: string, over: Record<string, any> = {}) => ({
  clientId,
  type: 'multi-tree-registration',
  geometry: { type: 'Point', coordinates: [11.6, 48.1] },
  interventionStartDate: '2024-03-04T11:00:00.000Z',
  interventionEndDate: '2024-03-04T11:00:00.000Z',
  species: [{ speciesName: 'Oak', count: 120 }],
  ...over,
});

const singleRow = (clientId: string, over: Record<string, any> = {}) =>
  row(clientId, { type: 'single-tree-registration', species: [{ speciesName: 'Oak', count: 1 }], ...over });

const dbError = (code: string) => Object.assign(new Error('Failed query'), { cause: { code } });

/** A database in memory. `refuse` throws for a chunk that holds the given row id. */
function setup(options: { alreadySaved?: string[]; deleted?: string[]; refuse?: { uid: string; code: string } } = {}) {
  const saved = new Map<any, any[]>([[intervention, []], [interventionSpecies, []], [tree, []], [treeRecord, []]]);
  const deleted = options.deleted ?? [];
  const taken = new Set([...(options.alreadySaved ?? []), ...deleted]);
  let transactions = 0;

  const makeDb = (target: Map<any, any[]>) => ({
    select: () => ({
      from: () => ({
        where: () => Object.assign(
          // The look up of rows that were already there.
          Promise.resolve([...taken].map((uid) => ({ uid, deletedAt: deleted.includes(uid) ? new Date() : null }))),
          { limit: async () => [{ approvalBoardEnabled: false, approvalSettings: null }] },
        ),
      }),
    }),
    insert: (table: any) => ({
      values: (values: any[]) => {
        if (table === intervention && options.refuse && values.some((v) => v.uid === options.refuse!.uid)) {
          const failed = Promise.reject(dbError(options.refuse.code));
          failed.catch(() => undefined);
          return { onConflictDoNothing: () => ({ returning: () => failed }) };
        }
        const fresh = table === intervention ? values.filter((v) => !taken.has(v.uid)) : values;
        const rows = fresh.map((v) => ({ ...v, id: Math.floor(Math.random() * 1e9) }));
        target.get(table)!.push(...rows);
        const result = { returning: async () => rows };
        return Object.assign(Promise.resolve(rows), result, { onConflictDoNothing: () => result });
      },
    }),
  });

  const db: any = makeDb(saved);
  db.transaction = async (work: (tx: any) => any) => {
    transactions += 1;
    const draft = new Map([...saved.keys()].map((table) => [table, [] as any[]]));
    const result = await work(makeDb(draft));
    for (const [table, rows] of draft) saved.get(table)!.push(...rows);
    return result;
  };

  const service = new InterventionsService({ db } as any, { log: jest.fn() } as any);
  jest.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);
  jest.spyOn((service as any).logger, 'error').mockImplementation(() => undefined);
  return {
    service,
    records: saved.get(intervention)!,
    species: saved.get(interventionSpecies)!,
    trees: saved.get(tree)!,
    treeRecords: saved.get(treeRecord)!,
    transactions: () => transactions,
  };
}

describe('bulk upload', () => {
  it('adds up the species as numbers, also when they arrive as text', async () => {
    const { service, records } = setup();
    await service.bulkInterventionUpload([
      row('inv_row1', { species: [{ speciesName: 'Oak', count: '120' }, { speciesName: 'Pine', count: 30 }] }),
    ] as any, membership);
    expect(records[0].totalTreeCount).toBe(150);
  });

  it('saves a single tree with its measurements, elevation and comment', async () => {
    const { service, records, species, trees, treeRecords } = setup();
    const result = await service.bulkInterventionUpload([
      singleRow('inv_row1', { height: 2.5, width: 0.8, altitude: 125, tag: 'T1', description: ' Near the river ' }),
    ] as any, membership);
    expect(result).toMatchObject({ passed: 1, failed: 0 });
    expect(records[0]).toMatchObject({ uid: 'inv_row1', description: 'Near the river', totalTreeCount: 1 });
    expect(trees[0]).toMatchObject({
      interventionId: records[0].id, interventionSpeciesId: species[0].id,
      height: 2.5, width: 0.8, altitude: '125', tag: 'T1', latitude: 48.1, longitude: 11.6,
    });
    expect(treeRecords[0]).toMatchObject({ treeId: trees[0].id, height: 2.5, width: 0.8, recordType: 'planting' });
  });

  it.each([
    ['a height that is not a number', singleRow('inv_bad1', { height: '2,5' }), 'height'],
    ['no location', row('inv_bad1', { geometry: null }), 'location'],
    ['a place that does not exist', row('inv_bad1', { geometry: { type: 'Point', coordinates: [11, 4712] } }), 'location'],
    ['no species', row('inv_bad1', { species: [] }), 'species'],
    ['a count below 1', row('inv_bad1', { species: [{ speciesName: 'Oak', count: 0 }] }), 'Oak'],
    ['a count that is not whole', row('inv_bad1', { species: [{ speciesName: 'Oak', count: 1.2 }] }), 'Oak'],
    ['more than one tree in a single tree', singleRow('inv_bad1', { species: [{ speciesName: 'Oak', count: 50 }] }), 'one tree'],
    ['an end before the start', row('inv_bad1', { interventionEndDate: '2023-01-01T00:00:00.000Z' }), 'end date'],
    ['no real date', row('inv_bad1', { interventionStartDate: null }), 'date'],
    ['an unknown type', row('inv_bad1', { type: 'nothing' }), 'type'],
  ])('names a row with %s and saves the others', async (_name, bad, word) => {
    const { service, records } = setup();
    const result = await service.bulkInterventionUpload([row('inv_good'), bad] as any, membership);
    expect(records.map((r) => r.uid)).toEqual(['inv_good']);
    expect(result.failedInterventionUid).toEqual([{ uid: 'inv_bad1', error: expect.stringContaining(word) }]);
    expect(result).toMatchObject({ totalProcessed: 2, passed: 1, failed: 1 });
  });

  it('counts rows an earlier try saved as saved, and adds nothing to them', async () => {
    const { service, records, species, trees } = setup({ alreadySaved: ['inv_row1'] });
    const result = await service.bulkInterventionUpload([singleRow('inv_row1'), row('inv_row2')] as any, membership);
    expect(result).toMatchObject({ passed: 2, failed: 0, alreadySaved: 1 });
    expect(records.map((r) => r.uid)).toEqual(['inv_row2']);
    expect(species).toHaveLength(1);
    expect(trees).toHaveLength(0);
  });

  it('does not call a row saved that was deleted in the meantime', async () => {
    const { service, records } = setup({ alreadySaved: ['inv_row1'], deleted: ['inv_row2'] });
    const result = await service.bulkInterventionUpload([row('inv_row1'), row('inv_row2')] as any, membership);
    expect(result).toMatchObject({ passed: 1, failed: 1, alreadySaved: 1, successfulInterventions: ['inv_row1'] });
    expect(result.failedInterventionUid).toEqual([{ uid: 'inv_row2', error: expect.stringContaining('deleted') }]);
    expect(records).toHaveLength(0);
  });

  it('saves one row when the same id comes twice in one upload', async () => {
    const { service, records, species } = setup();
    const result = await service.bulkInterventionUpload([row('inv_row1'), row('inv_row1')] as any, membership);
    expect(records).toHaveLength(1);
    expect(species).toHaveLength(1);
    expect(result).toMatchObject({ passed: 1, failed: 1 });
  });

  it('loses only the row the database refuses, not its neighbours', async () => {
    const { service, records, species, transactions } = setup({ refuse: { uid: 'inv_row7', code: '22P02' } });
    const rows = Array.from({ length: 100 }, (_, i) => row(`inv_row${i}`));
    const result = await service.bulkInterventionUpload(rows as any, membership);
    expect(result.failedInterventionUid.map((f: any) => f.uid)).toEqual(['inv_row7']);
    expect(records).toHaveLength(99);
    expect(species).toHaveLength(99);
    expect(transactions()).toBeLessThan(20);
  });

  it('stops at a database fault and reports every row that is not saved', async () => {
    const { service, records, transactions } = setup({ refuse: { uid: 'inv_row600', code: '57P01' } });
    const rows = Array.from({ length: 1200 }, (_, i) => row(`inv_row${i}`));
    const result = await service.bulkInterventionUpload(rows as any, membership);
    expect(records).toHaveLength(500);
    expect(result).toMatchObject({ passed: 500, failed: 700 });
    expect(result.failedInterventionUid[0].error).toContain('try again');
    expect(transactions()).toBe(2);
  });
});

describe('custom bulk upload', () => {
  const item = (clientId: string | undefined, plantDate: string) => ({
    clientId,
    beneficiary: 'A1',
    plantDate,
    species: [{ name: 'Oak', count: 10 }, { name: 'Pine', count: 5 }],
    geometry: { type: 'Polygon', coordinates: [[[11, 48, 500], [11.1, 48, 500], [11.1, 48.1, 500], [11, 48, 500]]] },
  });

  it('keeps the calendar day and refuses only the row with a wrong date', async () => {
    const { service, records } = setup();
    const result = await service.customBulkInterventionUpload({
      interventions: [item('inv_row1', '4/3/2024'), item('inv_row2', '31/02/2024'), item('inv_row3', '2024-03-04')],
    } as any, membership);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ uid: 'inv_row1', totalTreeCount: 15 });
    expect(records[0].interventionStartDate.toISOString()).toBe('2024-03-04T12:00:00.000Z');
    expect(result.failedInterventionUid.map((f: any) => f.uid)).toEqual(['inv_row2', 'inv_row3']);
  });

  it('still takes a page that sends no ids', async () => {
    const { service, records } = setup();
    await service.customBulkInterventionUpload({ interventions: [item(undefined, '04/03/2024')] } as any, membership);
    expect(records[0].uid).toMatch(/^inv_/);
  });
});
