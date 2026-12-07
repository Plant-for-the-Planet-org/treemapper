import { BadRequestException } from '@nestjs/common';
import { normalizeSatelliteCount } from './satellite-counts.service';
import { SaveSatelliteCountDto } from './dto/satellite-counts.dto';

const point = (id: string, source: string, status: string, extra: Record<string, unknown> = {}) => ({
  type: 'Feature',
  id,
  geometry: { type: 'Point', coordinates: [11.123456789, 48.1] },
  properties: { source, status, score: 0.5, crown_diameter_m: 4.2, ai_id: 3, ...extra },
});

const body = (features: unknown[], analysis: Record<string, unknown> = {}): SaveSatelliteCountDto => ({
  type: 'FeatureCollection',
  metadata: {
    counts: { ai_detected: 999, ai_rejected: 0, manual_added: 0, final: 999 }, // must be ignored
    analysis: { job_id: 'an_x', api_url: 'http://localhost:8000', model: 'deepforest-tree@cc21436', min_score: 0.2,
      summary: { ground_resolution_m: 0.25, aoi_area_ha: 3.5 }, warnings: ['coarse'], ...analysis },
    imagery: { releaseLabel: '2024-06-27', gsd: 0.3, imagery: { date: '2024-05-01' } },
  },
  features,
});

describe('normalizeSatelliteCount', () => {
  it('derives counts from the points, not from the client', () => {
    const n = normalizeSatelliteCount(body([
      point('a1', 'ai', 'confirmed'),
      point('a2', 'ai', 'rejected'),
      point('a3', 'ai', 'confirmed'),
      point('m1', 'manual', 'confirmed'),
      point('m2', 'manual', 'rejected'),
    ]));
    expect(n.counts).toEqual({ aiDetected: 3, aiRejected: 1, manualAdded: 1, finalCount: 3 });
    expect(n.points).toHaveLength(5);
  });

  it('keeps the columns it needs and rounds coordinates', () => {
    const n = normalizeSatelliteCount(body([point('a1', 'ai', 'confirmed')]));
    expect(n.model).toBe('deepforest-tree@cc21436');
    expect(n.minScore).toBe(0.2);
    expect(n.analysisJobId).toBe('an_x');
    expect(n.imageryRelease).toBe('2024-06-27');
    expect(n.imageryDate?.toISOString()).toBe('2024-05-01T00:00:00.000Z');
    expect(n.groundResolutionM).toBe(0.25);
    expect(n.aoiAreaHa).toBe(3.5);
    expect(n.points[0].lon).toBe(11.1234568);
  });

  it('accepts an empty review (zero trees is a valid count)', () => {
    expect(normalizeSatelliteCount(body([])).counts.finalCount).toBe(0);
  });

  it('replaces missing or repeated point keys', () => {
    const n = normalizeSatelliteCount(body([point('x', 'ai', 'confirmed'), point('x', 'manual', 'confirmed')]));
    expect(new Set(n.points.map((p) => p.key)).size).toBe(2);
  });

  it('drops out-of-range optional numbers instead of storing them', () => {
    const n = normalizeSatelliteCount(body([point('a', 'ai', 'confirmed', { score: 7, crown_diameter_m: -1 })]));
    expect(n.points[0].score).toBeNull();
    expect(n.points[0].crownDiameterM).toBeNull();
  });

  it.each([
    ['a bad coordinate', [{ ...point('a', 'ai', 'confirmed'), geometry: { type: 'Point', coordinates: [200, 0] } }]],
    ['an unknown source', [point('a', 'robot', 'confirmed')]],
    ['an unknown status', [point('a', 'ai', 'maybe')]],
    ['a non-point geometry', [{ ...point('a', 'ai', 'confirmed'), geometry: { type: 'LineString', coordinates: [] } }]],
  ])('rejects %s', (_why, features) => {
    expect(() => normalizeSatelliteCount(body(features as unknown[]))).toThrow(BadRequestException);
  });

  it('requires a model and a threshold between 0 and 1', () => {
    expect(() => normalizeSatelliteCount(body([], { model: '' }))).toThrow(BadRequestException);
    expect(() => normalizeSatelliteCount(body([], { min_score: 1.5 }))).toThrow(BadRequestException);
  });

  it('caps oversized free-form blocks', () => {
    const huge = { blob: 'x'.repeat(70 * 1024) };
    expect(() => normalizeSatelliteCount(body([], { summary: huge }))).toThrow(BadRequestException);
  });
});
