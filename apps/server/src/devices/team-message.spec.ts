import { DevicesService } from './devices.service';

// A drizzle stand-in: reads answer in order, inserts and updates are kept.
const fakeDb = (answers: any[][]) => {
  const inserted: any[] = [];
  const updates: any[] = [];
  const chain = (rows: () => any[]) => {
    const q: any = new Proxy(() => q, {
      get: (_t, key) => (key === 'then' ? (ok: any) => Promise.resolve(rows()).then(ok) : () => q),
      apply: () => q,
    });
    return q;
  };
  const db: any = {
    select: () => chain(() => answers.shift() ?? []),
    selectDistinct: () => chain(() => answers.shift() ?? []),
    insert: () => ({
      values: (rows: any[]) => {
        inserted.push(...rows);
        return { returning: async () => rows.map((_r, i) => ({ id: i + 1 })) };
      },
    }),
    update: () => ({ set: (values: any) => (updates.push(values), chain(() => [])) }),
    transaction: (work: any) => work(db),
  };
  return { db, inserted, updates };
};

const setup = (answers: any[][], acceptedTokens: string[]) => {
  const { db, inserted } = fakeDb(answers);
  const pushed: any[] = [];
  const push = {
    send: async (targets: any[]) => {
      pushed.push(...targets);
      return { configured: true, accepted: acceptedTokens.length, acceptedTokens, invalidTokens: [], error: null };
    },
  };
  const service: any = Object.create(DevicesService.prototype);
  Object.assign(service, {
    drizzle: { db }, pushService: push, auditService: { log: () => undefined }, logger: { error: () => undefined },
  });
  return { service: service as DevicesService, inserted, pushed };
};

describe('a message to the team', () => {
  const members = [1, 2, 3].map((userId) => ({ userId }));

  it('is in the app for every member, also those without a phone', async () => {
    const { service, inserted, pushed } = setup([members, [{ userId: 2, fcmToken: 'tok' }]], ['tok']);
    const result: any = await service.sendNotification(9, { title: 't', message: 'm', recipients: 'fleet' } as any, 1);
    expect(inserted.map((r) => r.userId)).toEqual([1, 2, 3]);
    expect(result.data).toMatchObject({ usersNotified: 3, usersInAppOnly: 2, pushAccepted: 1 });
    // The push opens this person's own copy.
    expect(pushed).toEqual([{ token: 'tok', data: { notificationUid: inserted[1].uid } }]);
  });

  it('says so when no phone could get a push', async () => {
    const { service, inserted, pushed } = setup([members, []], []);
    const result: any = await service.sendNotification(9, { title: 't', message: 'm', recipients: 'fleet' } as any, 1);
    expect([inserted.length, pushed.length, result.code]).toEqual([3, 0, 'notification_in_app_only']);
  });

  it('goes to nobody when the chosen devices are not in the project', async () => {
    const { service, inserted, pushed } = setup([members, []], []);
    const result: any = await service.sendNotification(
      9, { title: 't', message: 'm', recipients: 'selected', deviceUids: ['dev_x'] } as any, 1,
    );
    expect([inserted.length, pushed.length, result.code]).toEqual([0, 0, 'no_recipients']);
  });
});
