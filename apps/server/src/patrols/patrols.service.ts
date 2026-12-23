import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, gte, isNull, lt, sql, SQL } from 'drizzle-orm';
import { DrizzleService } from '../database/drizzle.service';
import { patrol, patrolPhoto, site, user } from '../database/schema/index';
import { generateUid } from '../util/uidGenerator';
import { ProjectGuardResponse } from '../projects/projects.service';
import { ListPatrolsQueryDto, UploadPatrolDto } from './dto/patrols.dto';

/** One cleaned track point: [lng, lat, epochMs, accuracyM]. */
export type PatrolTrackPoint = [number, number, number, number];

/** Roles that see every patrol of a project. Everyone else sees their own. */
const PATROL_MANAGER_ROLES = ['owner', 'admin'];

// A point dated this far outside the patrol window is a bad clock or a stale
// fix replayed by the OS, not part of the walk.
const POINT_TIME_SLACK_MS = 5 * 60 * 1000;

const EARTH_RADIUS_M = 6371008.8;

const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in metres. */
export const haversineMeters = (a: PatrolTrackPoint, b: PatrolTrackPoint): number => {
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
};

/**
 * Keep only well-formed points inside the patrol window, in time order.
 *
 * The payload is client-supplied, so this is the check that holds: a bad entry
 * is dropped rather than failing the whole patrol, because a patrol with one
 * odd point is still a patrol the ranger walked.
 */
export const normalizeTrackPoints = (
  raw: unknown[],
  startedAt: number,
  endedAt: number,
): PatrolTrackPoint[] => {
  const out: PatrolTrackPoint[] = [];
  for (const entry of raw) {
    if (!Array.isArray(entry) || entry.length < 3) continue;
    const [lng, lat, t, acc] = entry.map(Number);
    if (![lng, lat, t].every(Number.isFinite)) continue;
    if (lng < -180 || lng > 180 || lat < -90 || lat > 90) continue;
    if (t < startedAt - POINT_TIME_SLACK_MS || t > endedAt + POINT_TIME_SLACK_MS) continue;
    out.push([lng, lat, Math.round(t), Number.isFinite(acc) && acc >= 0 ? acc : -1]);
  }
  out.sort((a, b) => a[2] - b[2]);
  return out;
};

export const trackDistanceMeters = (points: PatrolTrackPoint[]): number => {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += haversineMeters(points[i - 1], points[i]);
  return Math.round(total * 10) / 10;
};

@Injectable()
export class PatrolsService {
  private readonly logger = new Logger(PatrolsService.name);

  constructor(private readonly drizzleService: DrizzleService) {}

  /**
   * Store one patrol recorded on a phone, with its photos.
   *
   * Idempotent on (project, clientId): a sync retried after a lost response
   * rewrites the same row and the same photo rows. The photos themselves were
   * already uploaded to storage through the presigned route; only their
   * filenames arrive here.
   */
  async uploadPatrol(dto: UploadPatrolDto, membership: ProjectGuardResponse) {
    const startedAt = new Date(dto.startedAt);
    const endedAt = new Date(dto.endedAt);
    if (endedAt.getTime() < startedAt.getTime()) {
      throw new BadRequestException('endedAt must not be before startedAt');
    }

    const points = normalizeTrackPoints(dto.points ?? [], startedAt.getTime(), endedAt.getTime());
    const distanceMeters = trackDistanceMeters(points);
    const durationSeconds = Math.round((endedAt.getTime() - startedAt.getTime()) / 1000);
    const trackSQL =
      points.length >= 2
        ? sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify({
            type: 'LineString',
            coordinates: points.map((p) => [p[0], p[1]]),
          })}), 4326)`
        : null;

    const db = this.drizzleService.db;

    const siteId = dto.siteUid ? await this.resolveSiteId(dto.siteUid, membership.projectId) : null;

    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: patrol.id, uid: patrol.uid, createdById: patrol.createdById, deletedAt: patrol.deletedAt })
        .from(patrol)
        .where(and(eq(patrol.projectId, membership.projectId), eq(patrol.clientId, dto.clientId)))
        .limit(1);

      if (existing && existing.createdById !== membership.userId) {
        throw new ForbiddenException('This patrol belongs to another user');
      }
      // Deleted on the dashboard after an earlier upload. Do not bring it back:
      // tell the phone it was received, so it stops retrying.
      if (existing?.deletedAt) {
        return { uid: existing.uid, pointCount: 0, photoCount: 0, distanceMeters: 0, deleted: true };
      }

      const values = {
        siteId,
        startedAt,
        endedAt,
        durationSeconds,
        distanceMeters,
        pointCount: points.length,
        track: trackSQL as any,
        trackPoints: points,
        notes: dto.notes?.trim() || null,
        metadata: { platform: dto.platform ?? null, appVersion: dto.appVersion ?? null },
      };

      const [row] = await tx
        .insert(patrol)
        .values({
          uid: generateUid('ptrl'),
          clientId: dto.clientId,
          projectId: membership.projectId,
          createdById: membership.userId,
          ...values,
        })
        .onConflictDoUpdate({
          target: [patrol.projectId, patrol.clientId],
          set: values,
        })
        .returning({ id: patrol.id, uid: patrol.uid });

      // One row per photo id: Postgres refuses an upsert that hits the same row
      // twice, and that would fail the whole patrol on every retry.
      const photos = [...new Map((dto.photos ?? []).map((p) => [p.clientId, p])).values()];
      if (photos.length) {
        await tx
          .insert(patrolPhoto)
          .values(
            photos.map((p) => ({
              uid: generateUid('ptph'),
              patrolId: row.id,
              clientId: p.clientId,
              image: p.image,
              note: p.note?.trim() || null,
              location: this.pointSQL(p.latitude, p.longitude) as any,
              takenAt: new Date(p.takenAt),
            })),
          )
          .onConflictDoUpdate({
            target: [patrolPhoto.patrolId, patrolPhoto.clientId],
            set: {
              image: sql`excluded.image`,
              note: sql`excluded.note`,
              location: sql`excluded.location`,
              takenAt: sql`excluded.taken_at`,
              deletedAt: null,
            },
          });
      }

      this.logger.log(
        `patrol ${row.uid} stored: project=${membership.projectId} points=${points.length}/${dto.points?.length ?? 0} photos=${photos.length} distance=${distanceMeters}m`,
      );

      return {
        uid: row.uid,
        pointCount: points.length,
        photoCount: photos.length,
        distanceMeters,
        deleted: false,
      };
    });
  }

  /** Patrols of a project, newest first, without their tracks. */
  async listPatrols(membership: ProjectGuardResponse, query: ListPatrolsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const where = this.visibleTo(membership, [
      query.from ? gte(patrol.startedAt, new Date(query.from)) : undefined,
      query.to ? lt(patrol.startedAt, new Date(query.to)) : undefined,
    ]);

    const db = this.drizzleService.db;
    const photoCount = sql<number>`(
      SELECT count(*)::int FROM ${patrolPhoto}
      WHERE ${patrolPhoto.patrolId} = ${patrol.id} AND ${patrolPhoto.deletedAt} IS NULL
    )`;

    const [rows, [totals]] = await Promise.all([
      db
        .select({
          uid: patrol.uid,
          startedAt: patrol.startedAt,
          endedAt: patrol.endedAt,
          durationSeconds: patrol.durationSeconds,
          distanceMeters: patrol.distanceMeters,
          pointCount: patrol.pointCount,
          notes: patrol.notes,
          photoCount,
          siteUid: site.uid,
          siteName: site.name,
          userUid: user.uid,
          userName: user.displayName,
          userImage: user.image,
        })
        .from(patrol)
        .leftJoin(site, eq(site.id, patrol.siteId))
        .innerJoin(user, eq(user.id, patrol.createdById))
        .where(where)
        .orderBy(desc(patrol.startedAt))
        .limit(limit)
        .offset((page - 1) * limit),
      db
        .select({
          count: sql<number>`count(*)::int`,
          distanceMeters: sql<number>`coalesce(sum(${patrol.distanceMeters}), 0)::float`,
          durationSeconds: sql<number>`coalesce(sum(${patrol.durationSeconds}), 0)::int`,
          walkers: sql<number>`count(distinct ${patrol.createdById})::int`,
        })
        .from(patrol)
        .where(where),
    ]);

    return {
      patrols: rows.map((r) => ({
        uid: r.uid,
        startedAt: r.startedAt,
        endedAt: r.endedAt,
        durationSeconds: r.durationSeconds,
        distanceMeters: r.distanceMeters,
        pointCount: r.pointCount,
        photoCount: r.photoCount,
        notes: r.notes,
        site: r.siteUid ? { uid: r.siteUid, name: r.siteName } : null,
        createdBy: { uid: r.userUid, name: r.userName, image: r.userImage },
      })),
      totals,
      page,
      limit,
    };
  }

  /** One patrol with its track and photos. */
  async getPatrol(membership: ProjectGuardResponse, patrolUid: string) {
    const db = this.drizzleService.db;
    const [row] = await db
      .select({
        id: patrol.id,
        uid: patrol.uid,
        startedAt: patrol.startedAt,
        endedAt: patrol.endedAt,
        durationSeconds: patrol.durationSeconds,
        distanceMeters: patrol.distanceMeters,
        pointCount: patrol.pointCount,
        notes: patrol.notes,
        trackPoints: patrol.trackPoints,
        track: sql<string | null>`ST_AsGeoJSON(${patrol.track})`,
        siteUid: site.uid,
        siteName: site.name,
        userUid: user.uid,
        userName: user.displayName,
        userImage: user.image,
      })
      .from(patrol)
      .leftJoin(site, eq(site.id, patrol.siteId))
      .innerJoin(user, eq(user.id, patrol.createdById))
      .where(this.visibleTo(membership, [eq(patrol.uid, patrolUid)]))
      .limit(1);

    if (!row) throw new NotFoundException('Patrol not found');

    const photos = await db
      .select({
        uid: patrolPhoto.uid,
        image: patrolPhoto.image,
        note: patrolPhoto.note,
        takenAt: patrolPhoto.takenAt,
        location: sql<string | null>`ST_AsGeoJSON(${patrolPhoto.location})`,
      })
      .from(patrolPhoto)
      .where(and(eq(patrolPhoto.patrolId, row.id), isNull(patrolPhoto.deletedAt)))
      .orderBy(patrolPhoto.takenAt);

    return {
      uid: row.uid,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      durationSeconds: row.durationSeconds,
      distanceMeters: row.distanceMeters,
      pointCount: row.pointCount,
      notes: row.notes,
      site: row.siteUid ? { uid: row.siteUid, name: row.siteName } : null,
      createdBy: { uid: row.userUid, name: row.userName, image: row.userImage },
      track: row.track ? JSON.parse(row.track) : null,
      trackPoints: (row.trackPoints as PatrolTrackPoint[] | null) ?? [],
      photos: photos.map((p) => ({
        uid: p.uid,
        image: p.image,
        note: p.note,
        takenAt: p.takenAt,
        location: p.location ? JSON.parse(p.location) : null,
      })),
    };
  }

  /** Soft delete. Owners and admins only (enforced by the route). */
  async deletePatrol(membership: ProjectGuardResponse, patrolUid: string) {
    const [row] = await this.drizzleService.db
      .update(patrol)
      .set({ deletedAt: new Date() })
      .where(and(eq(patrol.projectId, membership.projectId), eq(patrol.uid, patrolUid), isNull(patrol.deletedAt)))
      .returning({ uid: patrol.uid });
    if (!row) throw new NotFoundException('Patrol not found');
    return { uid: row.uid, deleted: true };
  }

  /**
   * Base filter for every read: this project, not deleted, and for anyone who
   * is not an owner or admin, only their own patrols. A track is a record of
   * where a person walked, so contributors do not see each other's.
   */
  private visibleTo(membership: ProjectGuardResponse, extra: Array<SQL | undefined>): SQL {
    const conditions: Array<SQL | undefined> = [
      eq(patrol.projectId, membership.projectId),
      isNull(patrol.deletedAt),
      ...extra,
    ];
    if (!PATROL_MANAGER_ROLES.includes(membership.role)) {
      conditions.push(eq(patrol.createdById, membership.userId));
    }
    return and(...conditions) as SQL;
  }

  private async resolveSiteId(siteUid: string, projectId: number): Promise<number | null> {
    const [row] = await this.drizzleService.db
      .select({ id: site.id })
      .from(site)
      .where(and(eq(site.uid, siteUid), eq(site.projectId, projectId), isNull(site.deletedAt)))
      .limit(1);
    // A site that was deleted, or one from another project, just leaves the
    // patrol without a site. It must not fail an upload recorded offline.
    return row?.id ?? null;
  }

  private pointSQL(lat?: number, lng?: number): SQL | null {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify({ type: 'Point', coordinates: [lng, lat] })}), 4326)`;
  }
}
