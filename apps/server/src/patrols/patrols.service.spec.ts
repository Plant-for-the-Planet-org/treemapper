import { haversineMeters, normalizeTrackPoints, trackDistanceMeters, PatrolTrackPoint } from './patrols.service';

describe('patrol track helpers', () => {
  const start = Date.UTC(2026, 10, 25, 8, 0, 0);
  const end = start + 60 * 60 * 1000;

  it('drops malformed, out-of-range and out-of-window points, and sorts by time', () => {
    const raw: unknown[] = [
      [79.1, 21.3, start + 2000, 5],
      [79.1, 21.3, start + 1000, 5],
      'not a point',
      [200, 21.3, start + 3000, 5], // longitude out of range
      [79.1, 95, start + 3000, 5], // latitude out of range
      [79.1, 21.3, end + 60 * 60 * 1000, 5], // an hour after the patrol
      [79.1, 21.3], // no time
      [79.1, 21.3, start + 4000], // no accuracy: kept, accuracy -1
    ];
    const out = normalizeTrackPoints(raw, start, end);
    expect(out.map((p) => p[2])).toEqual([start + 1000, start + 2000, start + 4000]);
    expect(out[2][3]).toBe(-1);
  });

  it('measures distance along the track', () => {
    const a: PatrolTrackPoint = [0, 0, start, 5];
    const b: PatrolTrackPoint = [0, 0.01, start + 1000, 5];
    // 0.01 degree of latitude is ~1112 m.
    expect(haversineMeters(a, b)).toBeGreaterThan(1100);
    expect(haversineMeters(a, b)).toBeLessThan(1125);
    expect(trackDistanceMeters([a, b, a])).toBeCloseTo(2 * haversineMeters(a, b), 0);
    expect(trackDistanceMeters([a])).toBe(0);
  });
});
