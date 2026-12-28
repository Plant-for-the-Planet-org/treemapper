import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, isNull, or, sql, SQL } from 'drizzle-orm';
import { DrizzleService } from '../database/drizzle.service';
import { EmailService } from '../email/email.service';
import { intervention, project, projectJoinDomain, site, speciesRequest, user, workspace } from '../database/schema/index';
import { maskEmail } from '../common/utils/mask-email';
import {
  Activity,
  DomainEvent,
  isEmpty,
  nextRunAt,
  parseRecipients,
  PendingApprovals,
  ProjectCreatedEvent,
  renderActivity,
  SpeciesRequestEvent,
  windowEndAt,
} from './admin-digest';

/** Rows read per kind per window. A window holding more is cut, and logged. */
const ROW_LIMIT = 2000;

/** A scan or an address that keeps failing never reaches back further than this. */
const MAX_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Emails a fixed list of TreeMapper admins (ADMIN_NOTIFICATION_EMAILS) about
 * new requests:
 *   - interventions and sites waiting on the approval board, platform
 *     workspace only
 *   - species requests, any workspace
 *   - email domains waiting for approval, any workspace
 *   - new projects, platform workspace only (personal projects left out)
 *
 * It scans instead of being called from each place that writes those rows.
 * Approval items are created in several code paths (web, bulk, mobile,
 * planned-tree recording), and a mobile sync or bulk upload makes hundreds in
 * a burst. A scan every few minutes finds them all, needs no change to any
 * write path, and sends one grouped email per window instead of one per row.
 *
 * Off unless ADMIN_EMAIL_NOTIFICATIONS=true. Two processes scanning the same
 * database (a deployed app and a laptop pointed at it) would each send every
 * email, so only the deploy that should send turns it on.
 *
 * Nothing is stored. Windows are aligned to the clock (see windowEndAt), so a
 * restart picks up at the current window and only a crash that keeps the
 * process down across a window boundary loses that window. Each address has its
 * own cursor, which moves only when its email went out. So after a failed scan,
 * or while the mail server refuses, a later tick retries a wider window for
 * exactly the addresses that missed it. The wait doubles with each failure: a
 * mail server can take an email and still report an error, and retrying every
 * few minutes would then send the same email all day.
 */
@Injectable()
export class AdminNotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AdminNotificationsService.name);
  private readonly enabled: boolean;
  private readonly recipients: string[];
  private readonly invalidRecipients: string[];
  private readonly intervalMs: number;
  private readonly dashboardUrl: string;
  private timer: NodeJS.Timeout | null = null;
  /** End of the newest window already scanned, and the same per address. */
  private cursor = 0;
  private readonly sentUntil = new Map<string, number>();
  /** Addresses whose last email failed: how often in a row, and when to try again. */
  private readonly failing = new Map<string, { times: number; nextAt: number }>();
  private running = false;
  private stopped = false;

  /** How long after a window closes it is scanned. Covers slow transactions. */
  static readonly LAG_MS = 2 * 60 * 1000;

  constructor(
    private readonly drizzle: DrizzleService,
    private readonly email: EmailService,
    config: ConfigService,
  ) {
    this.enabled = config.get<string>('ADMIN_EMAIL_NOTIFICATIONS') === 'true';
    const { valid, invalid } = parseRecipients(config.get<string>('ADMIN_NOTIFICATION_EMAILS'));
    this.recipients = valid;
    this.invalidRecipients = invalid;
    const minutes = Number.parseInt(config.get<string>('ADMIN_EMAIL_INTERVAL_MINUTES') ?? '', 10);
    this.intervalMs = (Number.isFinite(minutes) ? Math.min(Math.max(minutes, 1), 60) : 10) * 60 * 1000;
    this.dashboardUrl = (config.get<string>('DASHBOARD_URL') ?? '').trim();
  }

  onModuleInit() {
    if (!this.enabled) {
      this.logger.log('Admin activity emails are off (set ADMIN_EMAIL_NOTIFICATIONS=true to send them)');
      return;
    }
    if (this.invalidRecipients.length > 0) {
      this.logger.warn(`ADMIN_NOTIFICATION_EMAILS has ${this.invalidRecipients.length} entries that are not email addresses; they are skipped`);
    }
    if (this.recipients.length === 0) {
      this.logger.warn('Admin activity emails are on, but ADMIN_NOTIFICATION_EMAILS lists no address; nothing will be sent');
      return;
    }
    if (!this.dashboardUrl) {
      this.logger.warn('DASHBOARD_URL is not set, so admin emails will go out without links');
    }
    this.cursor = windowEndAt(Date.now(), this.intervalMs, AdminNotificationsService.LAG_MS);
    this.recipients.forEach((to) => this.sentUntil.set(to, this.cursor));
    this.logger.log(
      `Admin activity emails are on: every ${this.intervalMs / 60000} min to ${this.recipients.length} address(es)`,
    );
    this.schedule();
  }

  onModuleDestroy() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private schedule() {
    if (this.stopped) return;
    const at = nextRunAt(this.cursor, this.intervalMs, AdminNotificationsService.LAG_MS);
    this.timer = setTimeout(() => void this.tick(), Math.max(1000, at - Date.now()));
    this.timer.unref();
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const end = windowEndAt(Date.now(), this.intervalMs, AdminNotificationsService.LAG_MS);
      if (end > this.cursor) {
        // One scan per starting point: normally one, two while an address lags.
        const byStart = new Map<number, string[]>();
        for (const to of this.recipients) {
          if ((this.failing.get(to)?.nextAt ?? 0) > end) continue;
          const start = Math.max(this.sentUntil.get(to) ?? this.cursor, end - MAX_WINDOW_MS);
          byStart.set(start, [...(byStart.get(start) ?? []), to]);
        }
        // Before the scan, so that a failing one is retried at the next tick
        // and not every second. What is still to be sent is in `sentUntil`.
        this.cursor = end;
        for (const [start, recipients] of byStart) {
          const { missed } = await this.processWindow(new Date(start), new Date(end), recipients);
          for (const to of recipients) {
            if (missed.includes(to)) {
              const times = (this.failing.get(to)?.times ?? 0) + 1;
              this.failing.set(to, { times, nextAt: end + this.intervalMs * 2 ** Math.min(times - 1, 8) });
            } else {
              this.failing.delete(to);
              this.sentUntil.set(to, end);
            }
          }
        }
      }
    } catch (error) {
      this.logger.error('Admin email scan failed; the next scan retries this window', (error as Error)?.stack);
    } finally {
      this.running = false;
      this.schedule();
    }
  }

  /**
   * Reads everything new in [from, to) and emails it to the recipients.
   * `missed` lists the addresses whose email did not go out.
   * Public so a script can run one window by hand; it sends real email.
   */
  async processWindow(
    from: Date,
    to: Date,
    recipients: string[] = this.recipients,
  ): Promise<{ sent: number; missed: string[]; activity: Activity }> {
    const label = `${from.toISOString()} to ${to.toISOString()}`;
    const [approvals, species, domains, projects] = await Promise.all([
      this.readPendingApprovals(from, to),
      this.readSpeciesRequests(from, to),
      this.readDomains(from, to),
      this.readProjects(from, to),
    ]);
    const activity: Activity = { approvals, species, domains, projects };

    if (isEmpty(activity)) {
      this.logger.debug(`Window ${label}: nothing new`);
      return { sent: 0, missed: [], activity };
    }

    const { subject, context } = renderActivity(activity, this.dashboardUrl);
    let sent = 0;
    const missed: string[] = [];
    // One email per address, so recipients do not see each other, and one at
    // a time: parallel bursts are what SMTP providers throttle.
    for (const to of recipients) {
      const ok = await this.email.sendAdminActivityEmail({ to, subject, context });
      if (ok) sent++;
      else {
        missed.push(to);
        this.logger.warn(`Admin activity email to ${maskEmail(to)} failed; a later scan tries again`);
      }
    }

    this.logger.log(
      `Window ${label}: ${approvals.length} projects with pending approvals, ${species.length} species requests, ` +
        `${domains.length} domains, ${projects.length} projects; ${sent} emails sent, ${missed.length} failed`,
    );
    return { sent, missed, activity };
  }

  // ── Reads ──────────────────────────────────────────────────────────────────
  // Each one returns only rows still waiting when the scan runs: an item
  // approved within the window is not emailed.

  private inWindow(column: SQL, from: Date, to: Date): SQL {
    return sql`${column} >= ${from.toISOString()}::timestamptz AND ${column} < ${to.toISOString()}::timestamptz`;
  }

  /** Same rule as ProjectsService.isPlatformProject. */
  private isPlatformWorkspace(): SQL {
    return or(eq(workspace.slug, 'platform-projects'), eq(workspace.type, 'platform'))!;
  }

  private warnIfCut(kind: string, rows: unknown[]) {
    if (rows.length >= ROW_LIMIT) {
      this.logger.warn(`Admin email scan read the ${ROW_LIMIT}-row limit of ${kind}; some were left out of this window`);
    }
  }

  /**
   * Interventions and sites waiting on the approval board, counted per project
   * (platform workspace only). Two grouped queries, merged here.
   */
  private async readPendingApprovals(from: Date, to: Date): Promise<PendingApprovals[]> {
    // A resubmitted or newly recorded intervention gets a fresh submitted_at;
    // rows from paths that never set it fall back to created_at.
    const submitted = sql`coalesce(${intervention.submittedAt}, ${intervention.createdAt})`;
    const [interventions, sites] = await Promise.all([
      this.drizzle.db
        .select({
          workspaceUid: workspace.uid,
          workspaceName: workspace.name,
          projectUid: project.uid,
          projectName: project.name,
          count: sql<number>`count(*)::int`,
        })
        .from(intervention)
        .innerJoin(project, eq(project.id, intervention.projectId))
        .innerJoin(workspace, eq(workspace.id, project.workspaceId))
        .where(
          and(
            eq(intervention.reviewStatus, 'pending'),
            isNull(intervention.deletedAt),
            isNull(project.deletedAt),
            isNull(workspace.deletedAt),
            this.isPlatformWorkspace(),
            this.inWindow(submitted, from, to),
          ),
        )
        .groupBy(workspace.uid, workspace.name, project.uid, project.name)
        .limit(ROW_LIMIT),
      this.drizzle.db
        .select({
          workspaceUid: workspace.uid,
          workspaceName: workspace.name,
          projectUid: project.uid,
          projectName: project.name,
          count: sql<number>`count(*)::int`,
        })
        .from(site)
        .innerJoin(project, eq(project.id, site.projectId))
        .innerJoin(workspace, eq(workspace.id, project.workspaceId))
        .where(
          and(
            eq(site.reviewStatus, 'pending'),
            isNull(site.deletedAt),
            isNull(project.deletedAt),
            isNull(workspace.deletedAt),
            this.isPlatformWorkspace(),
            this.inWindow(sql`${site.createdAt}`, from, to),
          ),
        )
        .groupBy(workspace.uid, workspace.name, project.uid, project.name)
        .limit(ROW_LIMIT),
    ]);
    this.warnIfCut('projects with pending interventions', interventions);
    this.warnIfCut('projects with pending sites', sites);

    const byProject = new Map<string, PendingApprovals>();
    const entry = (r: { workspaceUid: string; workspaceName: string; projectUid: string; projectName: string }) => {
      let e = byProject.get(r.projectUid);
      if (!e) {
        e = {
          workspaceUid: r.workspaceUid,
          workspaceName: r.workspaceName,
          projectUid: r.projectUid,
          projectName: r.projectName,
          interventions: 0,
          sites: 0,
        };
        byProject.set(r.projectUid, e);
      }
      return e;
    };
    for (const r of interventions) entry(r).interventions += Number(r.count);
    for (const r of sites) entry(r).sites += Number(r.count);
    return [...byProject.values()];
  }

  private async readSpeciesRequests(from: Date, to: Date): Promise<SpeciesRequestEvent[]> {
    // project_id is nullable, so the project and workspace are left joins.
    const rows = await this.drizzle.db
      .select({
        workspaceUid: workspace.uid,
        workspaceName: workspace.name,
        projectName: project.name,
        actorName: user.displayName,
        scientificName: speciesRequest.scientificName,
        commonName: speciesRequest.commonName,
        projectDeletedAt: project.deletedAt,
      })
      .from(speciesRequest)
      .leftJoin(project, eq(project.id, speciesRequest.projectId))
      .leftJoin(workspace, eq(workspace.id, project.workspaceId))
      .leftJoin(user, eq(user.id, speciesRequest.requestedById))
      .where(
        and(
          eq(speciesRequest.status, 'pending'),
          isNull(speciesRequest.deletedAt),
          this.inWindow(sql`${speciesRequest.createdAt}`, from, to),
        ),
      )
      .orderBy(speciesRequest.createdAt)
      .limit(ROW_LIMIT);
    this.warnIfCut('species requests', rows);
    return rows.filter((r) => !r.projectDeletedAt).map(({ projectDeletedAt: _d, ...r }) => r);
  }

  private async readDomains(from: Date, to: Date): Promise<DomainEvent[]> {
    const rows = await this.drizzle.db
      .select({
        workspaceUid: workspace.uid,
        workspaceName: workspace.name,
        projectName: project.name,
        actorName: user.displayName,
        domain: projectJoinDomain.domain,
      })
      .from(projectJoinDomain)
      .innerJoin(project, eq(project.id, projectJoinDomain.projectId))
      .innerJoin(workspace, eq(workspace.id, project.workspaceId))
      .leftJoin(user, eq(user.id, projectJoinDomain.requestedById))
      .where(
        and(
          eq(projectJoinDomain.status, 'pending'),
          isNull(projectJoinDomain.deletedAt),
          isNull(project.deletedAt),
          this.inWindow(sql`${projectJoinDomain.createdAt}`, from, to),
        ),
      )
      .orderBy(projectJoinDomain.createdAt)
      .limit(ROW_LIMIT);
    this.warnIfCut('email domains', rows);
    return rows;
  }

  private async readProjects(from: Date, to: Date): Promise<ProjectCreatedEvent[]> {
    const rows = await this.drizzle.db
      .select({
        workspaceName: workspace.name,
        projectUid: project.uid,
        projectName: project.name,
        actorName: user.displayName,
      })
      .from(project)
      .innerJoin(workspace, eq(workspace.id, project.workspaceId))
      .leftJoin(user, eq(user.id, project.createdById))
      .where(
        and(
          // Personal projects are made by the app on its own (first sync with
          // no project, and account migration), so they are not news.
          eq(project.isPersonal, false),
          isNull(project.deletedAt),
          this.isPlatformWorkspace(),
          this.inWindow(sql`${project.createdAt}`, from, to),
        ),
      )
      .orderBy(project.createdAt)
      .limit(ROW_LIMIT);
    this.warnIfCut('projects', rows);
    return rows;
  }
}
