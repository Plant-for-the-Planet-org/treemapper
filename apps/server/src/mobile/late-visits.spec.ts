import { MobileService } from './mobile.service';
import { MonitoringPlotsService } from '../monitoring-plots/monitoring-plots.service';
import { tree as treeTable } from '../database/schema';
import { TreeStatus } from '../common/utils/tree-visits';

// A visit can reach the server after a newer one. It belongs in the history, but
// it must not take the tree back to how it was before.

const NOW = Date.parse('2026-12-12T12:00:00Z');
type Row = Record<string, any>;

const setup = (status: TreeStatus, history: Row[] = []) => {
  const saved = { records: [] as Row[], tree: {} as Row };
  const rows = history.map((h) => ({
    recordType: 'measurement', height: null, width: null, image: null, deletedAt: null, clientId: null,
    ...h, recordedAt: new Date(h.recordedAt),
  }));
  const written = (result: Row[]) => Object.assign(Promise.resolve(result), { returning: async () => result });
  const tx = {
    select: () => ({
      from: (table: unknown) => ({
        where: () => (table === treeTable ? { for: async () => [{ status, now: NOW }] } : Promise.resolve(rows)),
      }),
    }),
    insert: () => ({ values: (row: Row) => { if (row.recordType) saved.records.push(row); return written([row]); } }),
    update: () => ({ set: (row: Row) => ({ where: () => { Object.assign(saved.tree, row); return written([row]); } }) }),
  };
  const db = {
    select: () => ({ from: () => ({ innerJoin: () => ({ where: () => ({ limit: async () => [
      { id: 1, image: 'first.jpg', tree: { id: 1, status }, projectId: 1, siteId: null },
    ] }) }) }) }),
    transaction: (run: (t: typeof tx) => unknown) => run(tx),
  };
  const drizzle = { db } as any;
  const plots = new MonitoringPlotsService(drizzle, {} as any);
  const mobile = new MobileService(
    drizzle, {} as any, {} as any, {} as any, { assertCanWriteRecord: async () => undefined } as any,
  );
  return {
    saved,
    plotVisits: (...measurements: Row[]) =>
      plots.addRemeasurements({ plants: [{ treeUid: 't', measurements }] } as any, { projectId: 1, userId: 1 } as any),
    treeVisit: (visit: Row) => mobile.doRemeasurement({ tree: 't', ...visit } as any, 1),
  };
};

const plain = { status: 'remeasurement', length: 2, width: 3, date: '2026-12-05T10:00:00Z' };
const foundDead = { recordedAt: '2026-12-10T10:00:00Z', recordType: 'death' };
const measured = { recordedAt: '2026-12-10T10:00:00Z', height: 3, width: 4, image: 'new.jpg' };

describe('plot visits', () => {
  it('uses the first visit, also when the planting row is dated later', async () => {
    const { plotVisits, saved } = setup('alive', [{ recordType: 'planting', recordedAt: '2026-12-11' }]);
    await plotVisits(plain);
    expect(saved.tree).toMatchObject({ height: 2, width: 3, remeasured: true });
    expect(saved.tree).not.toHaveProperty('status');
  });

  it('keeps a tree dead when an older plain visit arrives', async () => {
    const { plotVisits, saved } = setup('dead', [foundDead]);
    await plotVisits(plain);
    expect(saved.records).toEqual([expect.objectContaining({ height: 2, previousStatus: null, newStatus: null })]);
    expect(saved.tree).not.toHaveProperty('status');
  });

  it('keeps the newer size and status when an older visit arrives', async () => {
    const { plotVisits, saved } = setup('alive', [measured]);
    await plotVisits(plain, { status: 'deceased', date: '2026-12-06T10:00:00Z' });
    expect(saved.records).toHaveLength(2);
    expect(saved.records[1]).toMatchObject({ previousStatus: 'alive', newStatus: 'dead' });
    ['height', 'width', 'status'].forEach((key) => expect(saved.tree).not.toHaveProperty(key));
  });

  it('takes the newest day when one upload mixes them up', async () => {
    const { plotVisits, saved } = setup('alive');
    await plotVisits({ ...plain, length: 3, date: '2026-12-10T10:00:00Z' }, plain);
    expect(saved.tree).toMatchObject({ height: 3 });
  });

  it.each(['sick', 'removed'] as const)('leaves a tree that was set to %s as it is', async (status) => {
    const { plotVisits, saved } = setup(status);
    await plotVisits(plain);
    expect(saved.tree).toMatchObject({ height: 2 });
    expect(saved.tree).not.toHaveProperty('status');
  });

  it('takes a death, and a later visit that finds the tree standing', async () => {
    const dead = setup('sick');
    await dead.plotVisits({ status: 'deceased', length: 0, width: 0, date: plain.date });
    expect(dead.saved.tree).toMatchObject({ status: 'dead', statusReason: 'Reported dead on device' });
    expect(dead.saved.tree).not.toHaveProperty('height');

    const standing = setup('dead', [{ ...foundDead, recordedAt: '2026-12-01T10:00:00Z' }]);
    await standing.plotVisits(plain);
    expect(standing.saved.tree).toMatchObject({ status: 'alive', statusReason: null });
  });

  it('saves a repeated upload once', async () => {
    const { plotVisits, saved } = setup('alive', [{ ...measured, clientId: 'a' }]);
    const { results } = await plotVisits({ ...plain, clientId: 'a' }, { ...plain, clientId: 'b' }, { ...plain, clientId: 'b' });
    expect(results[0]).toMatchObject({ inserted: 1, skipped: 2 });
    expect(saved.records).toHaveLength(1);
  });
});

describe('visits to other trees', () => {
  const size = { type: 'measurement', height: 2, width: 3, eventDate: '2026-12-05', imageFilename: 'old.jpg' };
  const death = { type: 'status', status: 'dead', statusReason: 'fire', eventDate: '2026-12-05' };

  it('uses the first visit', async () => {
    const { treeVisit, saved } = setup('alive');
    await treeVisit(size);
    expect(saved.tree).toMatchObject({ height: 2, width: 3, image: 'old.jpg', remeasured: true });
  });

  it('keeps the newer size, photo and status when an older visit arrives', async () => {
    const { treeVisit, saved } = setup('alive', [measured]);
    await treeVisit(size);
    await treeVisit(death);
    expect(saved.records.map((r) => r.recordType)).toEqual(['measurement', 'death']);
    ['height', 'width', 'image', 'status'].forEach((key) => expect(saved.tree).not.toHaveProperty(key));
  });

  it.each([['a size', size], ['a death', death]])('saves %s once, however often it is sent', async (_, visit) => {
    const first = setup('alive');
    await first.treeVisit({ ...visit, clientId: 'a', metadata: { public: { note: 'x' } } });
    expect(first.saved.records[0].metadata).toEqual({ public: { note: 'x' }, clientId: 'a' });

    const again = setup('alive', [{ ...measured, clientId: 'a' }]);
    await expect(again.treeVisit({ ...visit, clientId: 'a' })).resolves.toMatchObject({ success: true });
    expect(again.saved).toEqual({ records: [], tree: {} });
    // Another visit, and one from an older app that sends no id.
    await again.treeVisit({ ...visit, clientId: 'b' });
    await again.treeVisit(visit);
    expect(again.saved.records).toHaveLength(2);
  });

  it('saves a visit of today when the day is already tomorrow for the phone', async () => {
    const { treeVisit, saved } = setup('alive');
    await treeVisit({ ...size, eventDate: '2026-12-13' });
    expect(saved.records[0].recordedAt).toEqual(new Date(NOW));
  });
});
