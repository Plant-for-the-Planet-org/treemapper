import { PgDialect } from 'drizzle-orm/pg-core';
import { MobileService } from './mobile.service';

// A person who joins a project gets the records of that project, not all records again.

const setup = (answers: object[][]) => {
  const conditions: any[] = [];
  const query: any = {};
  for (const step of ['from', 'innerJoin', 'leftJoin', 'orderBy']) query[step] = () => query;
  query.where = (condition: unknown) => { conditions.push(condition); return query; };
  query.limit = () => query;
  query.offset = async () => answers.shift() ?? [];
  query.then = (done: any, failed: any) => Promise.resolve(answers.shift() ?? []).then(done, failed);
  const saved: any[] = [];
  const db = {
    select: () => query,
    selectDistinct: () => query,
    transaction: async (work: any) => work({
      insert: () => ({ values: (row: any) => { saved.push(row); return { returning: async () => [] }; } }),
      update: () => ({ set: () => ({ where: async () => undefined }) }),
    }),
  };
  const service = new MobileService(
    { db } as any, {} as any, {} as any, { assertCanWriteRecord: async () => undefined } as any,
  );
  jest.spyOn((service as any).logger, 'error').mockImplementation(() => undefined);
  const sent = (index: number) => new PgDialect().sqlToQuery(conditions[index]);
  return { service, sent, saved };
};

it('reads only the project that was asked for, still by the rules of the membership', async () => {
  const { service, sent } = setup([[]]);
  await expect(service.getProjectIntervention(1, '1', '6', 'proj_b')).resolves.toEqual({ items: [], project: 'proj_b' });
  const { sql, params } = sent(0);
  expect(sql).toContain('"project"."uid" = ');
  expect(sql).toContain('"site_access"');
  expect(params).toContain('proj_b');
});

it('reads all projects when none is named, as older apps ask', async () => {
  const { service, sent } = setup([[]]);
  await expect(service.getProjectIntervention(1, '1', '6')).resolves.toEqual({ items: [] });
  expect(sent(0).sql).not.toContain('"project"."uid" = ');
});

it('attaches a photo to a single tree that the app knows only by its record', async () => {
  const { service, sent, saved } = setup([[], [{ id: 5, interventionId: 2, projectId: 1, siteId: null }]]);
  await expect(service.updateInterventionImage({ treeUid: 'inv_1', filename: 'a.jpg' }, { id: 1 } as any)).resolves.toBe(true);
  expect(sent(1).params).toEqual(['inv_1', 'single']);
  expect(saved).toMatchObject([{ entityId: 5, filename: 'a.jpg' }]);
});

it('refuses a photo for a tree nobody knows', async () => {
  const { service } = setup([[], []]);
  await expect(service.updateInterventionImage({ treeUid: 'x', filename: 'a.jpg' }, { id: 1 } as any))
    .rejects.toMatchObject({ status: 404 });
});
