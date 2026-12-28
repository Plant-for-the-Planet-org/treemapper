import { PushService } from './push.service';

const config = (values: Record<string, string>) => ({ get: (key: string) => values[key] }) as any;

const ready = (answer: (messages: any[]) => any) => {
  const service: any = new PushService(config({}));
  const sent: any[][] = [];
  service.messaging = {
    sendEach: async (messages: any[]) => {
      sent.push(messages);
      return { responses: answer(messages) };
    },
  };
  return { service: service as PushService, sent };
};
const ok = (messages: any[]) => messages.map(() => ({ success: true }));

describe('the push switch', () => {
  // The key is read only after the switch, so a wrong one is enough here.
  const FIREBASE_SERVICE_ACCOUNT = '{"a":1}';
  it.each([undefined, 'false', '1', 'TRUE'])('sends nothing when PUSH_NOTIFICATIONS is %p', async (value) => {
    const service: any = new PushService(
      config({ FIREBASE_SERVICE_ACCOUNT, ...(value ? { PUSH_NOTIFICATIONS: value } : {}) }),
    );
    expect(service.isConfigured).toBe(false);
    expect(await service.sendToTokens(['t'], { title: 'a', message: 'b' })).toMatchObject({
      configured: false, accepted: 0, error: 'push_not_configured',
    });
  });
});

describe('sending', () => {
  it('sends one message per token, never to an old OneSignal id, and never to nobody', async () => {
    const { service, sent } = ready(ok);
    const result = await service.sendToTokens(
      ['a', 'a', 'b', '', '0f8fad5b-d9cb-469f-a165-70867728950e'],
      { title: 't', message: 'm' },
    );
    expect(sent.flat().map((m) => m.token)).toEqual(['a', 'b']);
    expect(result).toMatchObject({ accepted: 2, acceptedTokens: ['a', 'b'], error: null });
    // Only single tokens: a topic or condition would reach phones nobody listed.
    for (const m of sent.flat()) {
      expect(m.topic).toBeUndefined();
      expect(m.condition).toBeUndefined();
    }
    await service.sendToTokens([], { title: 't', message: 'm' });
    expect(sent).toHaveLength(1);
  });

  it('gives each phone its own notification id, so a repeat replaces the first', async () => {
    const { service, sent } = ready(ok);
    await service.send(
      [{ token: 'a', data: { notificationUid: 'noti_1' } }, { token: 'b', data: { notificationUid: 'noti_2' } }],
      { title: 't', message: 'm', data: { category: 'device' } },
    );
    const [a, b] = sent[0];
    expect(a.data).toEqual({ category: 'device', notificationUid: 'noti_1' });
    expect(a.android.notification.tag).toBe('noti_1');
    expect(b.apns.headers['apns-collapse-id']).toBe('noti_2');
  });

  it('tells dead tokens from other failures', async () => {
    const { service } = ready(() => [
      { success: true },
      { success: false, error: { code: 'messaging/registration-token-not-registered' } },
      { success: false, error: { code: 'messaging/internal-error' } },
    ]);
    expect(await service.sendToTokens(['a', 'b', 'c'], { title: 't', message: 'm' })).toMatchObject({
      acceptedTokens: ['a'], invalidTokens: ['b'], error: 'push_rejected',
    });
  });
});
