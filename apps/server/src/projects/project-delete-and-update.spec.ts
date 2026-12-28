import { ProjectsService } from './projects.service';

const make = (selects: any[][]) => {
  const updates: any[] = [];
  const chain = (rows: any[]) => {
    const q: any = new Proxy(() => q, {
      get: (_t, key) => (key === 'then' ? (ok: any) => Promise.resolve(rows).then(ok) : () => q),
      apply: () => q,
    });
    return q;
  };
  const tx = {
    select: () => chain(selects.shift() ?? []),
    update: () => ({ set: (values: any) => { updates.push(values); return chain([{ uid: 'gone' }]); } }),
  };
  const service: any = Object.create(ProjectsService.prototype);
  let committed = false;
  const invalidated: [string, boolean][] = [];
  service.drizzleService = {
    db: { transaction: async (run: any) => { const r = await run(tx); committed = true; return r; } },
  };
  service.projectCacheService = { invalidateProjectState: jest.fn() };
  service.userCacheService = { invalidateUser: async (u: any) => { invalidated.push([u.auth0Id, committed]); } };
  service.auditLogsService = { log: jest.fn() };
  return { service, updates, invalidated };
};

describe('deleting a project', () => {
  it('gives everyone whose home it was their best other project, or none', async () => {
    const { service, updates, invalidated } = make([
      [{ id: 1, auth0Id: 'owner' }, { id: 2, auth0Id: 'member' }],
      [
        { userId: 1, projectUid: 'first', workspaceUid: 'ws' },
        { userId: 1, projectUid: 'second', workspaceUid: 'ws' },
      ],
    ]);
    const res = await service.remove({ projectId: 9, userId: 1 }, { id: 1, auth0Id: 'owner' });
    expect(res.statusCode).toBe(200);
    expect(updates.slice(1)).toEqual([
      { primaryProjectUid: 'first', primaryWorkspaceUid: 'ws' },
      { primaryProjectUid: null, primaryWorkspaceUid: null },
    ]);
    // Cleared after the commit, or the old home project could be cached again.
    expect(new Set(invalidated.map(([id]) => id))).toEqual(new Set(['owner', 'member']));
    expect(invalidated.every(([, afterCommit]) => afterCommit)).toBe(true);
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
