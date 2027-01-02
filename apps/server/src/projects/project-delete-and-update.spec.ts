import { PgDialect } from 'drizzle-orm/pg-core';
import { ProjectsService } from './projects.service';

const make = (selects: any[][]) => {
  const updates: any[] = [];
  const wheres: any[] = [];
  const chain = (rows: any[]) => {
    const q: any = new Proxy(() => q, {
      get: (_t, key) => (key === 'then' ? (ok: any) => Promise.resolve(rows).then(ok)
        : (arg: any) => { if (key === 'where') wheres.push(arg); return q; }),
      apply: () => q,
    });
    return q;
  };
  const tx = {
    select: () => chain(selects.shift() ?? []),
    update: () => ({ set: (values: any) => { updates.push(values); return chain([{ uid: 'gone', slug: 'old-forest' }]); } }),
  };
  const service: any = Object.create(ProjectsService.prototype);
  let committed = false;
  const invalidated: [string, boolean][] = [];
  service.drizzleService = {
    db: { transaction: async (run: any) => { const r = await run(tx); committed = true; return r; } },
  };
  const pagesDropped: [string, string | null, boolean][] = [];
  service.projectCacheService = {
    invalidateProjectState: jest.fn(),
    invalidatePublicPage: async (uid: string, slug: string | null) => { pagesDropped.push([uid, slug, committed]); },
  };
  service.userCacheService = { invalidateUser: async (u: any) => { invalidated.push([u.auth0Id, committed]); } };
  service.auditLogsService = { log: jest.fn() };
  return { service, updates, invalidated, wheres, pagesDropped };
};

describe('deleting a project', () => {
  it('gives everyone whose home it was their best other project, or none', async () => {
    const { service, updates, invalidated, pagesDropped } = make([
      [{ id: 1, auth0Id: 'owner' }, { id: 2, auth0Id: 'member' }],
      [
        { userId: 1, projectUid: 'first', workspaceUid: 'ws' },
        { userId: 1, projectUid: 'second', workspaceUid: 'ws' },
      ],
    ]);
    const res = await service.remove({ projectId: 9, userId: 1 }, { id: 1, auth0Id: 'owner' });
    expect(res.statusCode).toBe(200);
    // Its Impact Page goes too, and only after the commit.
    expect(pagesDropped).toEqual([['gone', 'old-forest', true]]);
    expect(updates.slice(1)).toEqual([
      { primaryProjectUid: 'first', primaryWorkspaceUid: 'ws' },
      { primaryProjectUid: null, primaryWorkspaceUid: null },
    ]);
    // Cleared after the commit, or the old home project could be cached again.
    expect(new Set(invalidated.map(([id]) => id))).toEqual(new Set(['owner', 'member']));
    expect(invalidated.every(([, afterCommit]) => afterCommit)).toBe(true);
  });

  it('leaves the home project of the person deleting it alone when it is another one', async () => {
    const { service, updates, wheres } = make([[]]);
    const res = await service.remove({ projectId: 9, userId: 1 }, { id: 1, auth0Id: 'owner' });
    expect(res.statusCode).toBe(200);
    expect(updates).toHaveLength(1); // the project itself
    // Asked for by home project alone, not by who deletes.
    const asked = new PgDialect().sqlToQuery(wheres[1]);
    expect(asked.sql).toBe('"user"."primary_project_uid" = $1');
    expect(asked.params).toEqual(['gone']);
  });
});

describe('project intensity', () => {
  it.each([
    ['50', 50], [75, 75], [0, 0], ['100', 100],
    ['low', undefined], [101, undefined], [-1, undefined], ['', null], [null, null],
  ])('%p is stored as %p', async (sent, stored) => {
    const { service } = make([]);
    expect((await service.prepareUpdateData({ intensity: sent })).intensity).toBe(stored);
  });
});
