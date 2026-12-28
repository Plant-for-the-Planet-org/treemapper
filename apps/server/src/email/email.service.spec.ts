import { createTransport } from 'nodemailer';
import { AdminNotificationsService } from '../admin-notifications/admin-notifications.service';
import { ContactSupportService } from '../contact-support/contact-support.service';
import { ProjectsService } from '../projects/projects.service';
import { EmailService } from './email.service';

// Builds the whole email and keeps it in memory. Nothing is ever sent.
const setup = (values: Record<string, string>) => {
  const service: any = new EmailService({ get: (key: string, fallback?: string) => values[key] ?? fallback } as any);
  const memory = createTransport({ streamTransport: true, buffer: true });
  const sent: { raw: string; to: string[] }[] = [];
  service.transporter = {
    sendMail: async (mail: any) => {
      const info: any = await memory.sendMail(mail);
      sent.push({ raw: info.message.toString(), to: info.envelope.to });
    },
  };
  const errors: string[] = [];
  service.logger = { log: () => undefined, error: (text: string) => errors.push(text) };
  return { service, sent, errors };
};

const invite = {
  email: 'new@x.org', projectName: 'Forest', inviterName: 'Ana', token: 'tok', role: 'contributor',
  expiresAt: new Date('2026-12-31T00:00:00Z'),
};

describe('the invite email', () => {
  it('goes to one address and carries no note, whatever is sent', async () => {
    const { service, sent } = setup({ DASHBOARD_URL: 'https://x.org/dashboard' });
    const ok = await service.sendProjectInviteEmail({
      ...invite, projectName: 'A\r\nBcc: victim@y.org', inviterName: '<img src=x>\nCc: two@y.org', message: 'click-this',
    });
    expect(ok).toBe(true);
    expect(sent[0].to).toEqual(['new@x.org']);
    const [head, ...body] = sent[0].raw.split('\r\n\r\n');
    expect(head).not.toMatch(/^(b?cc):/im);
    expect(body.join('')).not.toContain('<img src=x>');
    expect(body.join('')).not.toContain('click-this');
  });

  it('is not sent with a button that leads nowhere', async () => {
    const { service, sent } = setup({});
    expect(await service.sendProjectInviteEmail(invite)).toBe(false);
    expect(sent).toHaveLength(0);
  });
});

it('a wrong template name sends nothing, not an invite', async () => {
  const { service, sent } = setup({ DASHBOARD_URL: 'https://x.org' });
  expect(await service.sendInviteDeclinedEmail({
    inviterEmail: 'a@x.org', inviterName: 'A', memberEmail: 'b@x.org', projectName: 'P',
  })).toBe(false);
  expect(sent).toHaveLength(0);
});

it('the log does not hold full addresses', async () => {
  const { service, errors } = setup({ DASHBOARD_URL: 'https://x.org' });
  service.transporter = { sendMail: async () => { throw new Error('550 <new@x.org> rejected, ask jane.doe@y.org.'); } };
  await service.sendProjectInviteEmail(invite);
  expect(errors.join()).toContain('n***@x.org');
  expect(errors.join()).not.toMatch(/new@x\.org|jane\.doe@/);
});

it('the contact form does not say "sent" when it was not', async () => {
  const service: any = new ContactSupportService({ sendContactSupportEmail: async () => false } as any);
  service.logger = { error: () => undefined };
  await expect(
    service.handleContactForm({ name: 'a', email: 'a@x.org', subject: 's', category: 'c', message: 'm' }),
  ).rejects.toThrow('could not be sent');
});

it('an invite whose email failed is taken back, so it can be sent again', async () => {
  const updates: any[] = [];
  const service: any = Object.create(ProjectsService.prototype);
  Object.assign(service, {
    drizzleService: {
      db: {
        transaction: async () => ({ invitation: { id: 5, token: 't' } }),
        update: () => ({ set: (v: any) => (updates.push(v), { where: async () => undefined }) }),
      },
    },
    emailService: { sendProjectInviteEmail: async () => false },
  });
  const result = await service.inviteMember('New@X.org', 'observer', { projectId: 1, userId: 2, projectName: 'P' }, {});
  expect(result).toMatchObject({ statusCode: 502, code: 'invite_email_failed' });
  expect(updates[0]).toMatchObject({ status: 'discarded', discardedById: 2, sentAt: null });
});

it('an admin address that keeps failing is tried less and less often', async () => {
  const start = Date.UTC(2026, 0, 1, 10, 3);
  jest.useFakeTimers({ now: start });
  const values: Record<string, string> = { ADMIN_EMAIL_NOTIFICATIONS: 'true', ADMIN_NOTIFICATION_EMAILS: 'a@x.org' };
  const service: any = new AdminNotificationsService({} as any, {} as any, { get: (k: string) => values[k] } as any);
  service.logger = { log: () => undefined, warn: () => undefined, error: () => undefined };
  const tries: number[] = [];
  service.processWindow = async (_from: Date, _to: Date, to: string[]) => {
    tries.push(Math.round((Date.now() - start) / 60000));
    return { sent: 0, missed: to };
  };
  service.onModuleInit();
  await jest.advanceTimersByTimeAsync(5 * 60 * 60 * 1000);
  service.onModuleDestroy();
  jest.useRealTimers();
  expect(tries).toEqual([9, 19, 39, 79, 159]);
});
