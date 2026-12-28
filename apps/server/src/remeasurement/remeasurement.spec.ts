import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { applyChanges, projectSchedule, resolveSettings, siteSchedules } from './remeasurement-schedule';
import { RemeasurementSettingsDto } from './remeasurement.dto';
import { buildReminder, DueSite, localHour, mayRemind, withOpened } from './reminder';

const DAY = 24 * 60 * 60 * 1000;
const T1 = new Date('2026-01-01T00:00:00.000Z');
const T2 = new Date('2026-06-01T00:00:00.000Z');
const fresh = () => resolveSettings(null);
const on = (changes = {}) => applyChanges(fresh(), { enabled: true, ...changes }, T1);

describe('settings', () => {
  it('is off and yearly until someone changes it', () => {
    expect(fresh()).toMatchObject({ enabled: false, everyMonths: 12, sites: {} });
  });

  it('ignores stored values it does not know', () => {
    const settings = resolveSettings({
      remeasurement: { enabled: 'yes', everyMonths: 5, since: 'x', sites: { a: { everyMonths: 0 }, b: { everyMonths: 7 } } },
    });
    expect(settings).toMatchObject({ enabled: false, everyMonths: 12, since: null });
    expect(settings.sites.a.everyMonths).toBe(0);
    expect(settings.sites.b.everyMonths).toBeNull();
  });

  it('lets a site differ, stop, and follow the project again', () => {
    let s = on({ sites: [{ uid: 'a', everyMonths: 24 }, { uid: 'b', everyMonths: 0 }] });
    expect(siteSchedules(s).map((x) => [x.site_uid, x.months])).toEqual([['a', 24], ['b', 0]]);
    s = applyChanges(s, { sites: [{ uid: 'a', everyMonths: null }] }, T2);
    expect(siteSchedules(s).find((x) => x.site_uid === 'a')!.months).toBe(12);
  });
});

describe('trees that become due because the schedule changed', () => {
  it('announces again after a shorter interval, not after a longer one', () => {
    expect(projectSchedule(applyChanges(on(), { everyMonths: 3 }, T2)).since).toBe(T2.toISOString());
    expect(projectSchedule(applyChanges(on(), { everyMonths: 24 }, T2)).since).toBe(T1.toISOString());
  });

  it('leaves a site with its own frequency alone when the project changes', () => {
    const s = applyChanges(on({ sites: [{ uid: 'a', everyMonths: 24 }] }), { everyMonths: 1 }, T2);
    expect(siteSchedules(s)[0]).toMatchObject({ months: 24, since: T1.toISOString() });
  });

  it('counts a site that starts again as shorter', () => {
    const s = applyChanges(on({ sites: [{ uid: 'a', everyMonths: 0 }] }), { sites: [{ uid: 'a', everyMonths: 24 }] }, T2);
    expect(siteSchedules(s)[0].since).toBe(T2.toISOString());
  });
});

describe('request', () => {
  const errors = (body: object) => validateSync(plainToInstance(RemeasurementSettingsDto, body)).length;
  it('takes known frequencies only', () => {
    expect(errors({ enabled: true, everyMonths: 6, sites: [{ uid: 'a', everyMonths: null }, { uid: 'b', everyMonths: 0 }] })).toBe(0);
    expect(errors({ everyMonths: 0 })).toBe(1);
    expect(errors({ everyMonths: null })).toBe(1);
    expect(errors({ sites: [{ uid: 'a', everyMonths: 5 }] })).toBe(1);
    expect(errors({ sites: [{ uid: 'a' }] })).toBe(1);
  });
});

describe('when', () => {
  const at = new Date('2026-12-27T03:30:00Z');
  it('waits for the morning where the person is', () => {
    expect(localHour(at, 'Asia/Kolkata')).toBe(9);
    expect(mayRemind(at, 'Asia/Kolkata', null)).toBe(true);
    expect(mayRemind(at, 'Europe/Berlin', null)).toBe(false);
  });
  it('uses UTC for a missing or unknown time zone', () => {
    expect(localHour(at, null)).toBe(3);
    expect(localHour(at, 'Mars/Base')).toBe(3);
  });
  it('writes at most once a week', () => {
    expect(mayRemind(at, 'Asia/Kolkata', new Date(at.getTime() - 6 * DAY))).toBe(false);
    expect(mayRemind(at, 'Asia/Kolkata', new Date(at.getTime() - 7 * DAY))).toBe(true);
  });
});

describe('what', () => {
  const site = (due: number, isFresh: number, name: string | null = 'North', duePlotTrees = 0): DueSite => ({
    siteUid: name, siteName: name, due, fresh: isFresh, duePlotTrees,
  });
  it('says nothing when every due tree was announced before', () => {
    expect(buildReminder('en', 'P', [site(40, 0)])).toBeNull();
    expect(buildReminder('en', 'P', [])).toBeNull();
  });
  it('announces old due trees on a site the person was given since', () => {
    const sites = [site(40, 0), site(5, 0, 'South'), site(2, 0, null)];
    expect(buildReminder('en', 'P', withOpened(sites, undefined))).toBeNull();
    expect(withOpened(sites, new Set(['South'])).map((s) => s.fresh)).toEqual([0, 5, 0]);
    expect(withOpened(sites, 'all').map((s) => s.fresh)).toEqual([40, 5, 2]);
  });
  it('counts all due trees, and names the site when there is one', () => {
    expect(buildReminder('en-US', 'P', [site(1200, 3)])!.message).toBe('1,200 trees are due in North (P).');
    expect(buildReminder('en', 'P', [site(1, 1, null)])!.message).toBe('1 tree is due in P.');
    expect(buildReminder('en', 'P', [site(4, 1), site(6, 0, 'South')])!.message).toBe('10 trees are due in P.');
  });
  it('speaks the language of the phone, else English', () => {
    expect(buildReminder('de-DE', 'P', [site(2, 1)])!.message).toBe('2 Bäume sind fällig in North (P).');
    expect(buildReminder('pt-BR', 'P', [site(1, 1, null)])!.message).toBe('1 árvore precisa ser medida de novo em P.');
    expect(buildReminder('mg', 'P', [site(2, 1)])!.title).toBe('Time to measure trees again');
  });
  it('opens the plots only when all due trees stand in plots', () => {
    expect(buildReminder('en', 'P', [site(5, 5, 'North', 5)])!.target).toBe('plots');
    expect(buildReminder('en', 'P', [site(5, 5, 'North', 4)])!.target).toBe('map');
  });
});
