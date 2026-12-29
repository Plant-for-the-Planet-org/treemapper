import { ApprovalBoardService } from './approval-board.service';

/**
 * A query builder stand-in: every chained call returns the same object, and
 * awaiting it yields the next queued result. Each `select()` starts a query.
 */
function fakeDb(results: unknown[][]) {
  const queue = [...results];
  let transactions = 0;
  const chain: any = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'then') {
          const value = queue.shift() ?? [];
          return (resolve: (v: unknown) => void) => resolve(value);
        }
        return () => chain;
      },
    },
  );
  const db: any = {
    select: () => chain,
    insert: () => chain,
    transaction: async (fn: (tx: unknown) => unknown) => {
      transactions++;
      return fn(db);
    },
  };
  return { db, transactions: () => transactions };
}

function service(results: unknown[][]) {
  const fake = fakeDb(results);
  const authz: any = { assertProjectAccess: jest.fn().mockResolvedValue(undefined) };
  const svc = new ApprovalBoardService({ db: fake.db } as any, authz, {} as any);
  return { svc, fake };
}

describe('ApprovalBoardService.getCurrentThread', () => {
  it.each(['approved', 'rejected'])(
    'returns null for a record %s straight from pending with no thread',
    async (reviewStatus) => {
      const { svc, fake } = service([
        [{ id: 1, projectId: 7, reviewStatus }], // the intervention
        [], // no open thread
        [], // no thread at all
      ]);
      await expect(svc.getCurrentThread('inv_1', 3)).resolves.toBeNull();
      // A decided record must not get a new thread opened on view.
      expect(fake.transactions()).toBe(0);
    },
  );

  it('returns null for a record that was never gated', async () => {
    const { svc } = service([[{ id: 1, projectId: 7, reviewStatus: null }]]);
    await expect(svc.getCurrentThread('inv_1', 3)).resolves.toBeNull();
  });
});
