import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, inArray, max, sql } from 'drizzle-orm';
import { canAccessSite } from '../common/site-access';
import { DrizzleService } from '../database/drizzle.service';
import { notifications, project } from '../database/schema';
import { DevicesService } from '../devices/devices.service';
import { PushService } from '../notification/push/push.service';
import { generateUid } from '../util/uidGenerator';
import { resolveSettings } from './remeasurement-schedule';
import { DueSite, buildReminder, mayRemind } from './reminder';
import { Recipient, RemeasurementService, remindingProjects } from './remeasurement.service';

const CATEGORY = 'remeasurement';
const HOUR_MS = 60 * 60 * 1000;

interface DueProject {
  id: number;
  uid: string;
  name: string;
  metadata: unknown;
}

/**
 * Tells people once when trees are due to be measured again: one push per
 * person and project, in the morning where they are.
 *
 * It scans, like the admin emails: nothing in the write paths calls it. What
 * was already announced is read from the reminders themselves (`notifications`,
 * per person and project), so a restart sends nothing twice and there is no
 * table for it. Deleted rows count too, or clearing the list would bring the
 * same reminder back.
 *
 * Off unless REMEASUREMENT_REMINDERS=true. A staging database holds the push
 * tokens of real phones, so only the server that should send turns it on.
 */
@Injectable()
export class RemeasurementRemindersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RemeasurementRemindersService.name);
  private readonly enabled: boolean;
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(
    private readonly drizzle: DrizzleService,
    private readonly remeasurement: RemeasurementService,
    private readonly push: PushService,
    private readonly devices: DevicesService,
    config: ConfigService,
  ) {
    this.enabled = config.get<string>('REMEASUREMENT_REMINDERS') === 'true';
  }

  onModuleInit() {
    if (!this.enabled) {
      this.logger.log('Remeasurement reminders are off (set REMEASUREMENT_REMINDERS=true to send them)');
      return;
    }
    if (!this.push.isConfigured) {
      this.logger.warn('Remeasurement reminders are on without push: they only show in the app');
    }
    this.schedule();
  }

  onModuleDestroy() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  /** Five minutes past every hour. */
  private schedule() {
    if (this.stopped) return;
    const wait = HOUR_MS - ((Date.now() - 5 * 60 * 1000) % HOUR_MS);
    this.timer = setTimeout(() => {
      void this.run(new Date())
        .catch((error) => this.logger.error('Remeasurement scan failed; the next one tries again', error?.stack))
        .finally(() => this.schedule());
    }, wait);
    this.timer.unref();
  }

  async run(now: Date): Promise<number> {
    const projects = await this.drizzle.db
      .select({ id: project.id, uid: project.uid, name: project.name, metadata: project.metadata })
      .from(project)
      .where(remindingProjects());
    let sent = 0;
    for (const row of projects) {
      try {
        sent += await this.remindProject(row, now);
      } catch (error) {
        // One project must not keep the others from their reminder.
        this.logger.error(`Remeasurement reminders failed for project ${row.uid}`, (error as Error)?.stack);
      }
    }
    if (sent > 0) this.logger.log(`Sent ${sent} remeasurement reminder(s)`);
    return sent;
  }

  private async lastReminders(db: Pick<DrizzleService['db'], 'select'>, projectId: number, userIds: number[]) {
    const rows = await db
      .select({ userId: notifications.userId, at: max(notifications.createdAt) })
      .from(notifications)
      .where(
        and(
          inArray(notifications.userId, userIds),
          eq(notifications.category, CATEGORY),
          eq(notifications.entityId, projectId),
        ),
      )
      .groupBy(notifications.userId);
    return new Map(rows.map((r) => [r.userId, r.at]));
  }

  private async remindProject(row: DueProject, now: Date): Promise<number> {
    const people = (await this.remeasurement.recipients(row.id)).filter((p) => p.phone);
    if (people.length === 0) return 0;
    const last = await this.lastReminders(this.drizzle.db, row.id, people.map((p) => p.userId));
    const ready = people.filter((p) => mayRemind(now, p.phone!.timezone, last.get(p.userId) ?? null));

    const settings = resolveSettings(row.metadata);
    // Most people of a project were last reminded at the same moment.
    const counted = new Map<number, DueSite[]>();
    let sent = 0;
    for (const person of ready) {
      const announcedUntil = last.get(person.userId) ?? null;
      const key = announcedUntil?.getTime() ?? 0;
      if (!counted.has(key)) {
        counted.set(key, await this.remeasurement.dueBySite(row.id, settings, now, announcedUntil));
      }
      const sites = counted.get(key)!.filter((s) => canAccessSite(person, s.siteUid, 'write'));
      const reminder = buildReminder(person.phone!.locale, row.name, sites);
      if (reminder && (await this.send(row, person, reminder, now))) sent++;
    }
    return sent;
  }

  private async send(
    row: DueProject,
    person: Recipient,
    reminder: NonNullable<ReturnType<typeof buildReminder>>,
    now: Date,
  ): Promise<boolean> {
    const uid = generateUid('noti');
    // The row is what stops a second reminder, so it is written before the push.
    // The lock is for a second server on this database, or an old one still
    // running during a deploy.
    const saved = await this.drizzle.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${CATEGORY}:${row.id}:${person.userId}`}))`);
      const last = await this.lastReminders(tx, row.id, [person.userId]);
      if (!mayRemind(now, person.phone!.timezone, last.get(person.userId) ?? null)) return false;
      await tx.insert(notifications).values({
        uid,
        userId: person.userId,
        type: 'tree',
        title: reminder.title,
        message: reminder.message,
        entityId: row.id,
        category: CATEGORY,
        // The app opens this from its list. No action text on purpose: older
        // apps draw a button for one, and it does nothing there.
        actionUrl: `${CATEGORY}/${row.uid}/${reminder.target}`,
        deliveryMethod: 'push',
        createdAt: now,
        sentAt: now,
      });
      return true;
    });
    if (!saved || person.phone!.tokens.length === 0) return saved;

    const push = await this.push.sendToTokens(person.phone!.tokens, {
      title: reminder.title,
      message: reminder.message,
      data: { category: CATEGORY, projectUid: row.uid, target: reminder.target, notificationUid: uid },
    });
    if (push.accepted > 0) {
      await this.drizzle.db.update(notifications).set({ deliveredAt: now }).where(eq(notifications.uid, uid));
    }
    if (push.invalidTokens.length > 0) await this.devices.clearInvalidFcmTokens(push.invalidTokens);
    return true;
  }
}
