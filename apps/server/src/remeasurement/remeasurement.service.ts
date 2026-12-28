import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, isNull, ne, sql, SQL } from 'drizzle-orm';
import { countedInterventionFilter } from '../approval-board/approval.util';
import { AuditService } from '../audit/audit.service';
import { canAccessSite, hasFullSiteAccess, SiteAccessMembership } from '../common/site-access';
import { DrizzleService } from '../database/drizzle.service';
import { intervention, project, projectMember, site, tree, treeRecord, user, userDevice } from '../database/schema';
import { isFcmToken } from '../notification/push/push.service';
import {
  applyChanges,
  projectSchedule,
  RemeasurementChanges,
  RemeasurementSettings,
  resolveSettings,
  siteSchedules,
} from './remeasurement-schedule';
import { DueSite } from './reminder';

/** A phone not opened for this long is most likely gone. Same as the Devices page. */
const DEVICE_ACTIVE_DAYS = 60;

/** How far ahead phones get due dates, so trees still turn due after weeks offline. */
const PHONE_HORIZON_DAYS = 90;

export interface Recipient extends SiteAccessMembership {
  memberId: number;
  userId: number;
  /** From the phone used last. Null when the person has no phone in use. */
  phone: { locale: string | null; timezone: string | null; tokens: string[] } | null;
}

export interface RemeasurementOverview {
  enabled: boolean;
  everyMonths: number;
  sites: { uid: string; name: string; everyMonths: number | null; due: number }[];
  dueWithoutSite: number;
  due: number;
  /** People who can measure, and how many of them a push can reach. */
  people: number;
  reachable: number;
}

/** Projects whose schedule counts right now. */
export const remindingProjects = (): SQL =>
  and(
    sql`${project.metadata}->'remeasurement'->'enabled' = 'true'::jsonb`,
    eq(project.isActive, true),
    inArray(project.status, ['active', 'in_review']),
    isNull(project.deletedAt),
  )!;

@Injectable()
export class RemeasurementService {
  constructor(
    private readonly drizzle: DrizzleService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Every living tree of a project with the date its next visit is due.
   *
   * The last visit comes from `tree_record`, because `last_measurement_date`
   * is empty on most trees that were measured. A planting record is no visit:
   * its date is often the day of the upload. Trees someone still has to
   * approve, and trees that are only planned, are left out. Approved late, a
   * tree counts as newly due from the approval on.
   */
  private trees(projectId: number, settings: RemeasurementSettings): SQL {
    const own = JSON.stringify(siteSchedules(settings));
    const rest = projectSchedule(settings);
    return sql`
      SELECT ${tree.uid} AS tree_uid, ${tree.treeType} AS tree_type, ${intervention.uid} AS intervention_uid,
             ${site.uid} AS site_uid, ${site.name} AS site_name, due.at AS due_at,
             GREATEST(
               due.at, ${tree.createdAt}, schedule.since,
               CASE WHEN ${intervention.reviewStatus} = 'approved' THEN ${intervention.approvedAt} END
             ) AS became_due_at
      FROM ${intervention}
      JOIN ${tree} ON ${tree.interventionId} = ${intervention.id}
        AND ${tree.deletedAt} IS NULL AND ${tree.status} NOT IN ('dead', 'removed')
      LEFT JOIN ${site} ON ${site.id} = ${intervention.siteId} AND ${site.deletedAt} IS NULL
      LEFT JOIN jsonb_to_recordset(${own}::jsonb) AS own(site_uid text, months int, since timestamptz)
        ON own.site_uid = ${site.uid}
      CROSS JOIN LATERAL (
        SELECT CASE WHEN own.site_uid IS NULL THEN ${rest.months}::int ELSE own.months END AS months,
               CASE WHEN own.site_uid IS NULL THEN ${rest.since}::timestamptz ELSE own.since END AS since
      ) schedule
      LEFT JOIN LATERAL (
        SELECT max(${treeRecord.recordedAt}) AS at FROM ${treeRecord}
        WHERE ${treeRecord.treeId} = ${tree.id} AND ${treeRecord.deletedAt} IS NULL
          AND ${treeRecord.recordType} <> 'planting'
      ) visit ON true
      CROSS JOIN LATERAL (
        SELECT GREATEST(
          COALESCE(${tree.plantingDate}, ${intervention.interventionStartDate}),
          ${tree.lastMeasurementDate}, visit.at
        ) + make_interval(months => schedule.months) AS at
      ) due
      WHERE ${intervention.projectId} = ${projectId} AND ${intervention.deletedAt} IS NULL
        AND ${countedInterventionFilter()} AND schedule.months > 0`;
  }

  /** Due trees per site. `announcedUntil` is when the reader last got a reminder. */
  async dueBySite(
    projectId: number,
    settings: RemeasurementSettings,
    now: Date,
    announcedUntil: Date | null = null,
  ): Promise<DueSite[]> {
    const at = now.toISOString();
    const result = await this.drizzle.db.execute(sql`
      SELECT site_uid, site_name, count(*)::int AS due,
             count(*) FILTER (WHERE became_due_at > ${announcedUntil?.toISOString() ?? '-infinity'}::timestamptz)::int AS fresh,
             count(*) FILTER (WHERE tree_type = 'plot')::int AS plot_trees
      FROM (${this.trees(projectId, settings)}) t
      WHERE due_at <= ${at}::timestamptz
      GROUP BY site_uid, site_name`);
    return (result.rows as any[]).map((r) => ({
      siteUid: r.site_uid,
      siteName: r.site_name,
      due: r.due,
      fresh: r.fresh,
      duePlotTrees: r.plot_trees,
    }));
  }

  /** The people of a project who may measure trees, with the phone each one uses. */
  async recipients(projectId: number): Promise<Recipient[]> {
    const members = await this.drizzle.db
      .select({
        memberId: projectMember.id,
        userId: projectMember.userId,
        role: projectMember.projectRole,
        siteAccess: projectMember.siteAccess,
        restrictedSites: projectMember.restrictedSites,
      })
      .from(projectMember)
      .innerJoin(user, eq(user.id, projectMember.userId))
      .where(
        and(
          eq(projectMember.projectId, projectId),
          eq(projectMember.status, 'active'),
          ne(projectMember.projectRole, 'observer'),
          isNull(projectMember.deletedAt),
          isNull(user.deletedAt),
        ),
      );
    if (members.length === 0) return [];

    const devices = await this.drizzle.db
      .select({
        userId: userDevice.userId,
        token: userDevice.fcmToken,
        allowed: userDevice.notificationPermission,
        locale: userDevice.locale,
        timezone: userDevice.timezone,
      })
      .from(userDevice)
      .where(
        and(
          inArray(userDevice.userId, members.map((m) => m.userId)),
          eq(userDevice.isActive, true),
          isNull(userDevice.deletedAt),
          gte(userDevice.lastActiveAt, new Date(Date.now() - DEVICE_ACTIVE_DAYS * 24 * 60 * 60 * 1000)),
        ),
      )
      .orderBy(desc(userDevice.lastActiveAt));

    return members
      .filter((m) => hasFullSiteAccess(m) || m.siteAccess === 'all_sites' || m.siteAccess === 'limited_access')
      .map((m) => {
        const own = devices.filter((d) => d.userId === m.userId);
        const phone = own.length
          ? {
              locale: own[0].locale,
              timezone: own[0].timezone,
              tokens: own.filter((d) => d.allowed && isFcmToken(d.token)).map((d) => d.token as string),
            }
          : null;
        return { ...m, phone };
      });
  }

  // ── Settings ───────────────────────────────────────────────────────────────

  async overview(projectId: number): Promise<RemeasurementOverview> {
    const [row] = await this.drizzle.db
      .select({ metadata: project.metadata })
      .from(project)
      .where(and(eq(project.id, projectId), isNull(project.deletedAt)))
      .limit(1);
    if (!row) throw new NotFoundException('Project not found');
    const settings = resolveSettings(row.metadata);

    const [sites, dueSites, people] = await Promise.all([
      this.drizzle.db
        .select({ uid: site.uid, name: site.name })
        .from(site)
        .where(and(eq(site.projectId, projectId), isNull(site.deletedAt)))
        .orderBy(asc(site.name)),
      this.dueBySite(projectId, settings, new Date()),
      this.recipients(projectId),
    ]);
    const dueOf = (uid: string | null) => dueSites.find((d) => d.siteUid === uid)?.due ?? 0;
    return {
      enabled: settings.enabled,
      everyMonths: settings.everyMonths,
      sites: sites.map((s) => ({ ...s, everyMonths: settings.sites[s.uid]?.everyMonths ?? null, due: dueOf(s.uid) })),
      dueWithoutSite: dueOf(null),
      due: dueSites.reduce((sum, d) => sum + d.due, 0),
      people: people.length,
      reachable: people.filter((p) => p.phone && p.phone.tokens.length > 0).length,
    };
  }

  async update(projectId: number, changes: RemeasurementChanges, userId: number): Promise<RemeasurementOverview> {
    const wanted = [...new Set((changes.sites ?? []).map((s) => s.uid))];
    if (wanted.length > 0) {
      const known = await this.drizzle.db
        .select({ uid: site.uid })
        .from(site)
        .where(and(eq(site.projectId, projectId), inArray(site.uid, wanted), isNull(site.deletedAt)));
      if (known.length !== wanted.length) {
        throw new BadRequestException({ message: 'Site not found in this project', code: 'site_not_found' });
      }
    }

    // Under a row lock: `metadata` is shared with other features, and two saves
    // at once would otherwise each write back the other's old copy.
    const uid = await this.drizzle.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ uid: project.uid, metadata: project.metadata })
        .from(project)
        .where(and(eq(project.id, projectId), isNull(project.deletedAt)))
        .limit(1)
        .for('update');
      if (!row) throw new NotFoundException('Project not found');
      const next = applyChanges(resolveSettings(row.metadata), changes, new Date());
      await tx
        .update(project)
        .set({ metadata: { ...((row.metadata as Record<string, unknown> | null) ?? {}), remeasurement: next } })
        .where(eq(project.id, projectId));
      return row.uid;
    });

    this.audit.log('project', {
      action: 'update',
      entityId: projectId,
      entityUid: uid,
      userId,
      projectId,
      newValues: { remeasurement: changes },
      source: 'web',
    });
    return this.overview(projectId);
  }

  // ── Phone ──────────────────────────────────────────────────────────────────

  /**
   * When the trees this person can measure are due, in epoch milliseconds.
   *
   * The phone cannot work this out: it never gets the visits other people
   * made, nor that a tree died. A tree that is not listed is not due within
   * the horizon. Single trees go under the id of their intervention, because
   * that is the only server id a phone has for them.
   */
  async dueForPhone(userId: number, now = new Date()) {
    const memberships = await this.drizzle.db
      .select({
        projectId: project.id,
        metadata: project.metadata,
        role: projectMember.projectRole,
        siteAccess: projectMember.siteAccess,
        restrictedSites: projectMember.restrictedSites,
      })
      .from(projectMember)
      .innerJoin(project, eq(project.id, projectMember.projectId))
      .where(
        and(
          eq(projectMember.userId, userId),
          eq(projectMember.status, 'active'),
          ne(projectMember.projectRole, 'observer'),
          isNull(projectMember.deletedAt),
          remindingProjects(),
        ),
      );

    const until = new Date(now.getTime() + PHONE_HORIZON_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const due = {
      single: {} as Record<string, number>,
      sample: {} as Record<string, number>,
      plot: {} as Record<string, number>,
    };
    for (const member of memberships) {
      const result = await this.drizzle.db.execute(sql`
        SELECT CASE WHEN tree_type = 'single' THEN intervention_uid ELSE tree_uid END AS id,
               tree_type, site_uid, floor(extract(epoch FROM max(due_at)) * 1000)::float8 AS at
        FROM (${this.trees(member.projectId, resolveSettings(member.metadata))}) t
        GROUP BY 1, 2, 3 HAVING max(due_at) <= ${until}::timestamptz`);
      for (const row of result.rows as any[]) {
        if (canAccessSite(member, row.site_uid, 'write')) due[row.tree_type as keyof typeof due][row.id] = Number(row.at);
      }
    }
    return due;
  }
}
