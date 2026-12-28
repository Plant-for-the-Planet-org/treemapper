import { AdminNotificationsService } from './admin-notifications.service';

const MIN = 60 * 1000;
const at = (minutes: number) => new Date(Date.UTC(2026, 0, 1, 10, minutes)).getTime();

describe('an admin email that did not go out', () => {
  afterEach(() => jest.useRealTimers());

  it('is sent with the next scan, to the address that missed it only', async () => {
    jest.useFakeTimers({ now: at(3) });
    const values: Record<string, string> = {
      ADMIN_EMAIL_NOTIFICATIONS: 'true', ADMIN_NOTIFICATION_EMAILS: 'a@x.org,b@x.org', DASHBOARD_URL: 'https://x.org',
    };
    let bIsDown = true;
    const mails: string[] = [];
    const email = {
      sendAdminActivityEmail: async ({ to }: { to: string }) => {
        if (to === 'b@x.org' && bIsDown) return false;
        mails.push(to);
        return true;
      },
    };
    const service: any = new AdminNotificationsService({} as any, email as any, { get: (k: string) => values[k] } as any);
    const windows: string[] = [];
    service.readPendingApprovals = async () => [];
    service.readSpeciesRequests = async () => [];
    service.readDomains = async () => [];
    service.readProjects = async (from: Date, to: Date) => {
      windows.push(`${from.getUTCMinutes()}-${to.getUTCMinutes()}`);
      return [{ workspaceName: 'w', projectUid: 'p', projectName: 'P', actorName: null }];
    };
    service.onModuleInit();

    await jest.advanceTimersByTimeAsync(10 * MIN);
    expect([windows, mails]).toEqual([['0-10'], ['a@x.org']]);

    bIsDown = false;
    await jest.advanceTimersByTimeAsync(10 * MIN);
    expect(windows).toEqual(['0-10', '10-20', '0-20']);
    expect(mails).toEqual(['a@x.org', 'a@x.org', 'b@x.org']);

    await jest.advanceTimersByTimeAsync(10 * MIN);
    expect(windows.slice(3)).toEqual(['20-30']);
    service.onModuleDestroy();
  });
});
