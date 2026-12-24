import { TreeVisit, newestValues, visitDate } from './tree-visits';

const visit = (date: string, found: Partial<TreeVisit> = {}): TreeVisit => ({
  recordedAt: new Date(date), height: null, width: null, image: null, ...found,
});
const none = { height: false, width: false, image: false, status: false };

describe('newestValues', () => {
  it('takes everything from the first visit', () => {
    expect(newestValues(visit('2026-12-05T10:00:00Z', { height: 2, width: 3, image: 'a.jpg' }), []))
      .toEqual({ height: true, width: true, image: true, status: true });
  });

  it('changes nothing for a visit older than one that found the same values', () => {
    const newer = visit('2026-12-10T10:00:00Z', { height: 3, width: 4, image: 'b.jpg' });
    expect(newestValues(visit('2026-12-05T10:00:00Z', { height: 2, width: 3, image: 'a.jpg' }), [newer])).toEqual(none);
  });

  it('fills in the size a newer visit did not measure, but not the status', () => {
    const foundDead = visit('2026-12-10T10:00:00Z');
    expect(newestValues(visit('2026-12-05T10:00:00Z', { height: 2, width: 3 }), [foundDead]))
      .toEqual({ height: true, width: true, image: false, status: false });
    expect(newestValues(visit('2026-12-05T10:00:00Z', { height: 2, width: 3 }), [visit('2026-12-10T10:00:00Z', { height: 3 })]))
      .toEqual({ height: false, width: true, image: false, status: false });
  });

  it('never takes a value the visit does not have', () => {
    expect(newestValues(visit('2026-12-05T10:00:00Z'), [])).toEqual({ ...none, status: true });
  });

  it('keeps the order of the day when both times are known', () => {
    const morning = visit('2026-12-10T08:00:00Z', { height: 2 });
    const evening = visit('2026-12-10T17:00:00Z', { height: 3 });
    expect(newestValues(morning, [evening]).height).toBe(false);
    expect(newestValues(evening, [morning]).height).toBe(true);
  });

  it('does not call a visit older when only its day is known', () => {
    const dashboard = visit('2026-12-10T08:15:00Z', { height: 2 });
    expect(newestValues(visit('2026-12-10', { height: 3 }), [dashboard]).height).toBe(true);
    expect(newestValues(visit('2026-12-09', { height: 3 }), [dashboard]).height).toBe(false);
  });
});

describe('visitDate', () => {
  const now = new Date('2026-12-10T23:00:00Z');

  it('keeps a date in the past and uses now without one', () => {
    expect(visitDate('2026-12-05', now)).toEqual(new Date('2026-12-05T00:00:00Z'));
    expect(visitDate(undefined, now)).toEqual(now);
  });

  it('turns a date ahead of our clock into now', () => {
    expect(visitDate('2026-12-11', now)).toEqual(now);
    expect(visitDate('2027-12-05T10:00:00Z', now)).toEqual(now);
  });
});
