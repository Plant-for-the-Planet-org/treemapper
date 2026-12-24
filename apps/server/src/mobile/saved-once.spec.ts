import { PgDialect } from 'drizzle-orm/pg-core';
import { MobileService } from './mobile.service';
import { MonitoringPlotsService } from '../monitoring-plots/monitoring-plots.service';
import { image, intervention, interventionSpecies, plotObservation, tree, treeRecord } from '../database/schema';

// A phone that gets no answer sends the same thing again, sometimes while the
// server still works on the first request. The second request has to wait for the
// record and only then look for what the first one saved.

const membership = { projectId: 1, userId: 2, role: 'contributor', siteAccess: 'all_sites' } as any;
const point = { type: 'Point', coordinates: [11, 48] };

/** `afterLock` is what the first request had saved, visible once it is done. */
const setup = (afterLock: [unknown, object][]) => {
  const added: unknown[] = [];
  const changed: unknown[] = [];
  const conditions = new Map<unknown, any>();
  let locked = false;
  const plan = { id: 1, uid: 'inv_1', projectId: 1, type: 'single-tree-registration', status: 'planning', siteUid: null };
  const query = (table: unknown): any => {
    const rows = () => {
      if (table === intervention) return [plan];
      if (table === interventionSpecies) return [{ id: 1, speciesName: 'Oak', isUnknown: true, scientificSpeciesId: null }];
      return locked ? afterLock.filter(([where]) => where === table).map(([, row]) => row) : [];
    };
    const step = () => query(table);
    return {
      innerJoin: step, limit: step, returning: step, onConflictDoNothing: step,
      where: (condition: any) => { conditions.set(table, condition); return step(); },
      for: () => { locked = true; return step(); },
      then: (done: any, failed: any) => Promise.resolve(rows()).then(done, failed),
    };
  };
  const db: any = {
    select: () => ({ from: query }),
    insert: (table: unknown) => ({ values: () => { added.push(table); return query(table); } }),
    update: (table: unknown) => ({ set: () => { changed.push(table); return query(table); } }),
    transaction: (work: (tx: any) => unknown) => work(db),
  };
  const mobile = new MobileService({ db } as any, {} as any, {} as any, {} as any, {} as any);
  const plots = new MonitoringPlotsService({ db } as any, {} as any);
  for (const service of [mobile, plots] as any[]) {
    jest.spyOn(service.logger, 'log').mockImplementation(() => undefined);
    jest.spyOn(service.logger, 'error').mockImplementation(() => undefined);
  }
  return { mobile, plots, added, changed, conditions };
};

it('records a plan once', async () => {
  const { mobile, added, changed } = setup([[tree, { id: 5, uid: 'tree_5', hid: 'H5', createdById: 2 }]]);
  await mobile.recordPlannedIntervention('inv_1', { geometry: point } as any, membership);
  expect(changed).toContain(tree);
  expect(added).not.toContain(tree);
});

it('leaves a plan alone that somebody else recorded a moment ago', async () => {
  const { mobile, added, changed } = setup([[tree, { id: 5, uid: 'tree_5', hid: 'H5', createdById: 99 }]]);
  await expect(mobile.recordPlannedIntervention('inv_1', { geometry: point } as any, membership)).rejects.toMatchObject({ status: 403 });
  expect([...added, ...changed]).toEqual([]);
});

it('adds a plant to a plot once', async () => {
  const { plots, added } = setup([[treeRecord, { treeUid: 'tree_5', treeHid: 'H5', cid: 'a' }]]);
  const plant = { clientId: 'a', speciesName: 'Oak', latitude: 48, longitude: 11 };
  await expect(plots.addPlotPlants({ plotUid: 'inv_1', plants: [plant] } as any, membership)).resolves.toMatchObject({
    plants: [{ clientId: 'a', treeUid: 'tree_5', treeHid: 'H5' }],
  });
  expect(added).toEqual([]);
});

it('adds an observation to a plot once', async () => {
  const { plots, added } = setup([[plotObservation, { uid: 'plobs_5', cid: 'a' }]]);
  const observation = { clientId: 'a', type: 'canopy_cover', observedAt: '2026-12-01T00:00:00Z', value: 40 };
  await expect(plots.addPlotObservations({ plotUid: 'inv_1', observations: [observation] } as any, membership)).resolves.toMatchObject({
    observations: [{ clientId: 'a', uid: 'plobs_5' }],
  });
  expect(added).toEqual([]);
});

it('never puts a new plant on a species row that was retired', async () => {
  const { plots, conditions } = setup([[treeRecord, { treeUid: 'tree_5', treeHid: 'H5', cid: 'a' }]]);
  await plots.addPlotPlants({ plotUid: 'inv_1', plants: [{ clientId: 'a', speciesName: 'Oak' }] } as any, membership);
  expect(new PgDialect().sqlToQuery(conditions.get(interventionSpecies)).sql).toContain('"deleted_at" IS NULL');
});

// After the answer the phone counts everything in the upload as sent. So what it
// noted between the two requests must be saved, although the plot is known.
describe('a plot or plant that is sent again', () => {
  it('saves the visits noted since the first try', async () => {
    const { plots } = setup([[treeRecord, { treeUid: 'tree_5', treeHid: 'H5', cid: 'a', clientId: 'visit_1' }]]);
    const save = jest.spyOn(plots, 'addRemeasurements').mockResolvedValue({ total: 1, results: [] });
    const visit = (clientId?: string) => ({ clientId, status: 'remeasurement', length: 2, date: '2026-12-02' });
    const plant = { clientId: 'a', speciesName: 'Oak', timeline: [visit('visit_1'), visit('visit_2'), visit()] };
    await plots.addPlotPlants({ plotUid: 'inv_1', plants: [plant] } as any, membership);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toEqual({ plants: [{ treeUid: 'tree_5', measurements: [visit('visit_2')] }] });
  });

  const sendAgain = async (stored: object = {}) => {
    const { plots } = setup([]);
    const db = (plots as any).drizzleService.db;
    const answer = (rows: object[]): any => Object.assign(Promise.resolve(rows), { where: () => answer(rows), limit: () => answer(rows) });
    db.select = () => ({ from: (table: unknown) => answer(
      table === image
        ? [{ takenAt: new Date('2026-12-01T10:00:00.123Z') }]
        : [{ id: 1, uid: 'inv_1', hid: 'H1', projectId: 1, deletedAt: null, ...stored }],
    ) });
    const observations = jest.spyOn(plots, 'addPlotObservations').mockResolvedValue({} as any);
    const photos = jest.spyOn(plots, 'addPlotImages').mockResolvedValue({} as any);
    const result = await plots.uploadMonitoringPlot({
      clientId: 'plot_1',
      observations: [{ clientId: 'o1', type: 'x', observedAt: '2026-12-01' }],
      images: [
        { filename: 'sent-again.jpg', capturedAt: '2026-12-01T10:00:00.123Z' },
        { filename: 'new.jpg', capturedAt: '2026-12-02T10:00:00.000Z' },
      ],
    } as any, membership);
    expect(result).toMatchObject({ id: 'inv_1', hid: 'H1' });
    return { observations, photos };
  };

  it('hands over its observations and only the photos that are new', async () => {
    const { observations, photos } = await sendAgain();
    expect(observations.mock.calls[0][0]).toMatchObject({ plotUid: 'inv_1', observations: [{ clientId: 'o1' }] });
    expect(photos.mock.calls[0][0]).toMatchObject({ plotUid: 'inv_1', images: [{ filename: 'new.jpg' }] });
  });

  it.each([['deleted', { deletedAt: new Date() }], ['in another project', { projectId: 9 }]])(
    'adds nothing to a plot that is %s', async (_, stored) => {
      const { observations, photos } = await sendAgain(stored);
      expect(observations).not.toHaveBeenCalled();
      expect(photos).not.toHaveBeenCalled();
    },
  );
});
