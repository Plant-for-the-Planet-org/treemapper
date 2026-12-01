import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { DrizzleService } from '../database/drizzle.service';
import { intervention, interventionSatelliteCount, user } from '../database/schema/index';
import { generateUid } from '../util/uidGenerator';
import { ProjectGuardResponse } from '../projects/projects.service';
import { SATELLITE_COUNT_LIMITS, SaveSatelliteCountDto } from './dto/satellite-counts.dto';

export type PointSource = 'ai' | 'manual';
export type PointStatus = 'confirmed' | 'rejected';

/** One stored point. `key` is the client's stable id for the point. */
export interface StoredPoint {
  key: string;
  lon: number;
  lat: number;
  source: PointSource;
  status: PointStatus;
  score: number | null;
  crownDiameterM: number | null;
  aiId: number | null;
}

export interface NormalizedSatelliteCount {
  points: StoredPoint[];
  counts: { aiDetected: number; aiRejected: number; manualAdded: number; finalCount: number };
  model: string;
  minScore: number;
  analysisJobId: string | null;
  analysis: Record<string, unknown>;
  imagery: Record<string, unknown>;
  imageryDate: Date | null;
  imageryRelease: string | null;
  groundResolutionM: number | null;
  aoiAreaHa: number | null;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const finiteOrNull = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

const shortText = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, SATELLITE_COUNT_LIMITS.TEXT) : null;

const round7 = (v: number) => Math.round(v * 1e7) / 1e7;

function checkSize(name: string, value: unknown) {
  if (JSON.stringify(value).length > SATELLITE_COUNT_LIMITS.BLOCK_BYTES) {
    throw new BadRequestException(`metadata.${name} is too large.`);
  }
}

/**
 * Validate the reviewed collection the web client sends and derive what is
 * stored. Pure, so it is unit tested without a database.
 *
 * The payload is client-supplied, so this is the check that holds: the four
 * counts are recomputed from the points (the client's `metadata.counts` is
 * ignored), every point must be a real coordinate with a known source and
 * status, and the free-form blocks are size-capped.
 */
export function normalizeSatelliteCount(dto: SaveSatelliteCountDto): NormalizedSatelliteCount {
  const meta = dto.metadata;
  const analysisIn = meta.analysis;
  if (!isObj(analysisIn)) throw new BadRequestException('metadata.analysis is required.');
  const imageryIn = meta.imagery;
  if (!isObj(imageryIn)) throw new BadRequestException('metadata.imagery is required.');

  const model = shortText(analysisIn.model);
  if (!model) throw new BadRequestException('metadata.analysis.model is required.');
  const minScore = finiteOrNull(analysisIn.min_score);
  if (minScore === null || minScore <= 0 || minScore >= 1) {
    throw new BadRequestException('metadata.analysis.min_score must be between 0 and 1.');
  }

  const summary = isObj(analysisIn.summary) ? analysisIn.summary : {};
  const warnings = Array.isArray(analysisIn.warnings)
    ? analysisIn.warnings
        .filter((w): w is string => typeof w === 'string')
        .slice(0, SATELLITE_COUNT_LIMITS.WARNINGS)
        .map((w) => w.slice(0, 1000))
    : [];
  const analysis = {
    job_id: shortText(analysisIn.job_id),
    api_url: shortText(analysisIn.api_url),
    model,
    min_score: minScore,
    summary,
    warnings,
  };
  checkSize('analysis', analysis);
  checkSize('imagery', imageryIn);

  const points: StoredPoint[] = [];
  const seen = new Set<string>();
  dto.features.forEach((f, i) => {
    const bad = (why: string) => new BadRequestException(`features[${i}]: ${why}`);
    if (!isObj(f) || !isObj(f.geometry) || f.geometry.type !== 'Point') throw bad('must be a Point feature.');
    const coords = f.geometry.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) throw bad('needs [lon, lat].');
    const [lon, lat] = coords.map(Number);
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < -180 || lon > 180 || lat < -90 || lat > 90) {
      throw bad('has an invalid coordinate.');
    }
    const p = isObj(f.properties) ? f.properties : {};
    if (p.source !== 'ai' && p.source !== 'manual') throw bad("source must be 'ai' or 'manual'.");
    if (p.status !== 'confirmed' && p.status !== 'rejected') throw bad("status must be 'confirmed' or 'rejected'.");

    let key = (typeof f.id === 'string' || typeof f.id === 'number') ? String(f.id).slice(0, 64) : '';
    if (!key || seen.has(key)) key = `p-${i}`;
    seen.add(key);

    const aiId = finiteOrNull(p.ai_id);
    const score = finiteOrNull(p.score);
    const crown = finiteOrNull(p.crown_diameter_m);
    points.push({
      key,
      lon: round7(lon),
      lat: round7(lat),
      source: p.source,
      status: p.status,
      score: score !== null && score >= 0 && score <= 1 ? score : null,
      crownDiameterM: crown !== null && crown >= 0 ? crown : null,
      aiId: aiId !== null ? Math.trunc(aiId) : null,
    });
  });

  // Same rule as countPoints in the web client: a rejected manual point is
  // simply not a tree, it does not reduce the count.
  const ai = points.filter((p) => p.source === 'ai');
  const aiRejected = ai.filter((p) => p.status === 'rejected').length;
  const manualAdded = points.filter((p) => p.source === 'manual' && p.status === 'confirmed').length;
  const counts = {
    aiDetected: ai.length,
    aiRejected,
    manualAdded,
    finalCount: ai.length - aiRejected + manualAdded,
  };

  const metaImagery = isObj(imageryIn.imagery) ? imageryIn.imagery : {};
  const dateText = typeof metaImagery.date === 'string' ? metaImagery.date : null;
  const imageryDate = dateText && !Number.isNaN(Date.parse(dateText)) ? new Date(dateText) : null;

  return {
    points,
    counts,
    model,
    minScore,
    analysisJobId: analysis.job_id,
    analysis,
    imagery: imageryIn,
    imageryDate,
    imageryRelease: shortText(imageryIn.releaseLabel),
    groundResolutionM: finiteOrNull(summary.ground_resolution_m) ?? finiteOrNull(imageryIn.gsd),
    aoiAreaHa: finiteOrNull(summary.aoi_area_ha),
  };
}

@Injectable()
export class SatelliteCountsService {
  constructor(private readonly drizzleService: DrizzleService) {}

  /** Summary of every live count, newest first. No points: lists stay small. */
  async list(membership: ProjectGuardResponse, interventionUid: string) {
    const inv = await this.resolveIntervention(membership, interventionUid);
    const rows = await this.drizzleService.db
      .select({
        uid: interventionSatelliteCount.uid,
        finalCount: interventionSatelliteCount.finalCount,
        aiDetected: interventionSatelliteCount.aiDetected,
        aiRejected: interventionSatelliteCount.aiRejected,
        manualAdded: interventionSatelliteCount.manualAdded,
        model: interventionSatelliteCount.model,
        minScore: interventionSatelliteCount.minScore,
        imageryDate: interventionSatelliteCount.imageryDate,
        imageryRelease: interventionSatelliteCount.imageryRelease,
        reviewedAt: interventionSatelliteCount.reviewedAt,
        reviewedByUid: user.uid,
        reviewedByName: user.displayName,
      })
      .from(interventionSatelliteCount)
      .innerJoin(user, eq(user.id, interventionSatelliteCount.createdById))
      .where(and(eq(interventionSatelliteCount.interventionId, inv.id), isNull(interventionSatelliteCount.deletedAt)))
      .orderBy(desc(interventionSatelliteCount.createdAt), desc(interventionSatelliteCount.id));

    return rows.map(({ reviewedByUid, reviewedByName, ...r }) => ({
      ...r,
      reviewedBy: { uid: reviewedByUid, name: reviewedByName },
    }));
  }

  /**
   * One count as the reviewed GeoJSON collection the web client works with.
   * `countUid` null means the current (newest) one, and answers null rather
   * than 404 when none is saved: "no count yet" is a normal state.
   */
  async get(membership: ProjectGuardResponse, interventionUid: string, countUid: string | null) {
    const inv = await this.resolveIntervention(membership, interventionUid);
    const conditions = [
      eq(interventionSatelliteCount.interventionId, inv.id),
      isNull(interventionSatelliteCount.deletedAt),
    ];
    if (countUid) conditions.push(eq(interventionSatelliteCount.uid, countUid));

    const [row] = await this.drizzleService.db
      .select({ count: interventionSatelliteCount, reviewerUid: user.uid, reviewerName: user.displayName })
      .from(interventionSatelliteCount)
      .innerJoin(user, eq(user.id, interventionSatelliteCount.createdById))
      .where(and(...conditions))
      .orderBy(desc(interventionSatelliteCount.createdAt), desc(interventionSatelliteCount.id))
      .limit(1);

    if (!row) {
      if (countUid) throw new NotFoundException('Satellite count not found');
      return null;
    }
    return this.toCollection(row.count, inv, { uid: row.reviewerUid, name: row.reviewerName });
  }

  async save(membership: ProjectGuardResponse, interventionUid: string, dto: SaveSatelliteCountDto) {
    const inv = await this.resolveIntervention(membership, interventionUid);
    const n = normalizeSatelliteCount(dto);

    const [row] = await this.drizzleService.db
      .insert(interventionSatelliteCount)
      .values({
        uid: generateUid('satc'),
        interventionId: inv.id,
        createdById: membership.userId,
        ...n.counts,
        model: n.model,
        minScore: n.minScore,
        analysisJobId: n.analysisJobId,
        imageryDate: n.imageryDate,
        imageryRelease: n.imageryRelease,
        groundResolutionM: n.groundResolutionM,
        aoiAreaHa: n.aoiAreaHa,
        points: n.points,
        analysis: n.analysis,
        imagery: n.imagery,
      })
      .returning();

    const [reviewer] = await this.drizzleService.db
      .select({ uid: user.uid, name: user.displayName })
      .from(user)
      .where(eq(user.id, membership.userId))
      .limit(1);
    return this.toCollection(row, inv, reviewer ?? { uid: null, name: null });
  }

  async remove(membership: ProjectGuardResponse, interventionUid: string, countUid: string) {
    const inv = await this.resolveIntervention(membership, interventionUid);
    const [row] = await this.drizzleService.db
      .update(interventionSatelliteCount)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(interventionSatelliteCount.interventionId, inv.id),
          eq(interventionSatelliteCount.uid, countUid),
          isNull(interventionSatelliteCount.deletedAt),
        ),
      )
      .returning({ uid: interventionSatelliteCount.uid });
    if (!row) throw new NotFoundException('Satellite count not found');
    return { uid: row.uid, deleted: true };
  }

  /** The intervention must belong to the project the guard cleared, and be live. */
  private async resolveIntervention(membership: ProjectGuardResponse, interventionUid: string) {
    const [inv] = await this.drizzleService.db
      .select({ id: intervention.id, uid: intervention.uid, hid: intervention.hid })
      .from(intervention)
      .where(
        and(
          eq(intervention.uid, interventionUid),
          eq(intervention.projectId, membership.projectId),
          isNull(intervention.deletedAt),
        ),
      )
      .limit(1);
    if (!inv) throw new NotFoundException('Intervention not found');
    return inv;
  }

  /**
   * Rebuild the shape of the web client's ReviewedCollection, so the review
   * screen loads a saved count exactly as it built it. `metadata.count_uid`
   * is the one addition.
   */
  private toCollection(
    row: typeof interventionSatelliteCount.$inferSelect,
    inv: { uid: string; hid: string },
    reviewer: { uid: string | null; name: string | null },
  ) {
    const points = (row.points as StoredPoint[]) ?? [];
    return {
      type: 'FeatureCollection' as const,
      metadata: {
        version: 1 as const,
        count_uid: row.uid,
        intervention_uid: inv.uid,
        intervention_hid: inv.hid,
        counts: {
          ai_detected: row.aiDetected,
          ai_rejected: row.aiRejected,
          manual_added: row.manualAdded,
          final: row.finalCount,
        },
        reviewed: true as const,
        reviewed_at: row.reviewedAt.toISOString(),
        reviewed_by: { id: reviewer.uid ?? undefined, name: reviewer.name ?? undefined },
        analysis: row.analysis,
        imagery: row.imagery,
      },
      features: points.map((p) => ({
        type: 'Feature' as const,
        id: p.key,
        geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] },
        properties: {
          source: p.source,
          status: p.status,
          score: p.score,
          crown_diameter_m: p.crownDiameterM,
          ai_id: p.aiId,
        },
      })),
    };
  }
}
