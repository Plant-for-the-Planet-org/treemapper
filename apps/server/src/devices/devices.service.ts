import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, desc, eq, gte, inArray, isNotNull, isNull } from 'drizzle-orm';
import { DrizzleService } from '../database/drizzle.service';
import {
  notifications,
  project,
  projectMember,
  user,
  userDevice,
  workspaceMember,
} from '../database/schema/index';
import { generateUid } from '../util/uidGenerator';
import { AuditService } from '../audit/audit.service';
import { CacheService } from '../cache/cache.service';
import { isFcmToken, PushService } from '../notification/push/push.service';
import { SendDeviceNotificationDto } from './dto/devices.dto';
import {
  ProjectDevice,
  ProjectDeviceStats,
  ProjectDevicesResponse,
} from './entity/device.entity';

// A device counts as "online" if it pinged us (lastActiveAt) within this many
// minutes. The mobile app stamps lastActiveAt on every app open.
const ONLINE_WINDOW_MINUTES = 15;

// How long a device may go unseen before it drops out of the fleet.
//
// `deviceId` is a random uuid the app keeps in AsyncStorage, which the OS
// destroys on uninstall and on Android's "Clear data". The next launch mints a
// new one, and because `device_id` is unique that is always a new row -- so one
// person who reinstalls a few times owns several rows and nothing ever retires
// them. Left alone they inflate every count on the dashboard, and worst of all
// they keep contributing a pending-sync backlog that no longer exists anywhere.
//
// So the fleet is "devices seen recently", not "rows in the table". Nothing is
// deleted by this: it is a read filter, and setting it to 0 shows everything
// again. `registerOrUpdateDevice` also retires the obvious reinstall case on
// the write side, and admins can remove a device by hand.
const ACTIVE_WINDOW_DAYS = 60;

const activeSince = (): Date =>
  new Date(Date.now() - ACTIVE_WINDOW_DAYS * 24 * 60 * 60 * 1000);

// The fallback in getLatestAppBuild sorts the whole user_device table on a
// column with no index, so it is cached rather than run once per fleet load.
// Short, because the number only moves when a release rolls out, and a few
// minutes of staleness on an "update available" badge costs nothing.
const LATEST_BUILD_CACHE_KEY = 'devices:latest-app-build';
const LATEST_BUILD_CACHE_TTL_MS = 5 * 60 * 1000;

const ROWS_PER_INSERT = 1000;

interface ProjectMemberRow {
  userId: number;
  role: string;
}

// A device resolved as a push target, carrying enough to write the in-app row
// and address the push.
interface TargetDevice {
  userId: number;
  fcmToken: string | null;
}

@Injectable()
export class DevicesService {
  private readonly logger = new Logger(DevicesService.name);

  constructor(
    private readonly drizzle: DrizzleService,
    private readonly configService: ConfigService,
    private readonly pushService: PushService,
    private readonly auditService: AuditService,
    private readonly cacheService: CacheService,
  ) {}

  // Active, non-deleted members of the project. Devices belong to users, so a
  // project's devices are the devices of its members.
  private async getProjectMembers(projectId: number): Promise<ProjectMemberRow[]> {
    const rows = await this.drizzle.db
      .select({
        userId: projectMember.userId,
        role: projectMember.projectRole,
      })
      .from(projectMember)
      .innerJoin(user, eq(user.id, projectMember.userId))
      .where(
        and(
          eq(projectMember.projectId, projectId),
          eq(projectMember.status, 'active'),
          isNull(projectMember.deletedAt),
          isNull(user.deletedAt),
        ),
      );
    return rows.map((r) => ({ userId: r.userId, role: r.role }));
  }

  // The build the fleet is measured against, for the "needs update" flag.
  //
  // LATEST_MOBILE_APP_BUILD is authoritative when set. Without it we fall back
  // to the highest build seen across all registered devices, which is a decent
  // proxy for the newest release and needs no maintenance. The fallback cannot
  // know about a release nobody has installed yet, so set the env var if you
  // want the flag to be exact right after a store rollout.
  private async getLatestAppBuild(): Promise<{
    build: number | null;
    version: string | null;
  }> {
    const configuredBuild = this.configService.get<string>('LATEST_MOBILE_APP_BUILD');
    const configuredVersion =
      this.configService.get<string>('LATEST_MOBILE_APP_VERSION') || null;

    if (configuredBuild) {
      const parsed = Number.parseInt(configuredBuild, 10);
      if (Number.isFinite(parsed)) {
        return { build: parsed, version: configuredVersion };
      }
      this.logger.warn(
        `LATEST_MOBILE_APP_BUILD is not a number ("${configuredBuild}"); falling back to the highest observed build.`,
      );
    }

    const observed = await this.cacheService.getOrSet(
      LATEST_BUILD_CACHE_KEY,
      async () => {
        const rows = await this.drizzle.db
          .select({ build: userDevice.appBuild, version: userDevice.appVersion })
          .from(userDevice)
          .where(
            and(
              isNotNull(userDevice.appBuild),
              isNull(userDevice.deletedAt),
              // Same window as the fleet: the bar is the newest build someone
              // is actually running, not one a long-dead row remembers.
              gte(userDevice.lastActiveAt, activeSince()),
            ),
          )
          .orderBy(desc(userDevice.appBuild))
          .limit(1);

        // An object, not a bare value: getOrSet treats null as a miss, so a
        // fleet with no reported builds would re-run the scan every time.
        return { build: rows[0]?.build ?? null, version: rows[0]?.version ?? null };
      },
      LATEST_BUILD_CACHE_TTL_MS,
    );

    return {
      build: observed?.build ?? null,
      version: observed?.version ?? configuredVersion,
    };
  }

  private emptyStats(): ProjectDeviceStats {
    return {
      members: 0,
      total: 0,
      online: 0,
      notificationsEnabled: 0,
      inactive: 0,
      ios: 0,
      android: 0,
      needsUpdate: 0,
      pendingSync: 0,
      draftsPending: 0,
      fixRequired: 0,
    };
  }

  /**
   * The members whose whole device this viewer may see into and act on.
   *
   * A device belongs to a person, not to a project: its error log, its
   * unsynced-work counts and the device itself cover every project that person
   * works in. So an admin of one project used to read errors raised while
   * the member worked on another project, and could remove the phone from
   * every fleet at once. Now that needs the viewer to administer every project
   * the member is in (directly, or as owner or admin of its workspace). A
   * superadmin and the member themself always qualify.
   */
  private async fullyAdministered(viewerId: number, memberIds: number[]): Promise<Set<number>> {
    const result = new Set<number>(memberIds.filter((id) => id === viewerId));
    const others = memberIds.filter((id) => id !== viewerId);
    if (others.length === 0) return result;

    const [viewer] = await this.drizzle.db
      .select({ type: user.type })
      .from(user)
      .where(eq(user.id, viewerId))
      .limit(1);
    if (viewer?.type === 'superadmin') {
      others.forEach((id) => result.add(id));
      return result;
    }

    const [direct, viaWorkspace, memberships] = await Promise.all([
      this.drizzle.db
        .select({ projectId: projectMember.projectId })
        .from(projectMember)
        .where(and(
          eq(projectMember.userId, viewerId),
          inArray(projectMember.projectRole, ['owner', 'admin']),
          isNull(projectMember.deletedAt),
        )),
      this.drizzle.db
        .select({ projectId: project.id })
        .from(project)
        .innerJoin(workspaceMember, eq(workspaceMember.workspaceId, project.workspaceId))
        .where(and(
          eq(workspaceMember.userId, viewerId),
          inArray(workspaceMember.role, ['owner', 'admin']),
          isNull(project.deletedAt),
        )),
      this.drizzle.db
        .select({ userId: projectMember.userId, projectId: projectMember.projectId })
        .from(projectMember)
        .innerJoin(project, eq(project.id, projectMember.projectId))
        .where(and(
          inArray(projectMember.userId, others),
          isNull(projectMember.deletedAt),
          isNull(project.deletedAt),
        )),
    ]);

    const administered = new Set<number>([...direct, ...viaWorkspace].map((r) => r.projectId));
    const outside = new Set<number>();
    for (const row of memberships) {
      if (!administered.has(row.projectId)) outside.add(row.userId);
    }
    others.forEach((id) => { if (!outside.has(id)) result.add(id); });
    return result;
  }

  private async assertMayActOnDevice(projectId: number, deviceUid: string, actorUserId: number) {
    const [device] = await this.drizzle.db
      .select({ userId: userDevice.userId })
      .from(userDevice)
      .where(and(eq(userDevice.uid, deviceUid), isNull(userDevice.deletedAt)))
      .limit(1);
    if (!device) return; // the scoped update below answers not-found
    const allowed = await this.fullyAdministered(actorUserId, [device.userId]);
    if (!allowed.has(device.userId)) {
      throw new ForbiddenException({
        message: 'This person also works in projects you do not manage, so only they or an admin of all of them can change this device.',
        code: 'device_outside_your_projects',
      });
    }
  }

  async getProjectDevices(projectId: number, viewerId: number): Promise<ProjectDevicesResponse> {
    const members = await this.getProjectMembers(projectId);
    if (members.length === 0) {
      return {
        devices: [],
        stats: this.emptyStats(),
        latestAppBuild: null,
        latestAppVersion: null,
      };
    }

    const memberIds = members.map((m) => m.userId);
    const roleByUserId = new Map(members.map((m) => [m.userId, m.role]));

    const [rows, latest] = await Promise.all([
      this.drizzle.db
        // No deviceId: it is the key registerOrUpdateDevice upserts on, and
        // handing it to the dashboard would let anyone who can read this list
        // claim the row. See ProjectDevice.
        .select({
          uid: userDevice.uid,
          deviceName: userDevice.deviceName,
          deviceModel: userDevice.deviceModel,
          deviceOs: userDevice.deviceOs,
          osVersion: userDevice.osVersion,
          appVersion: userDevice.appVersion,
          appBuild: userDevice.appBuild,
          locale: userDevice.locale,
          timezone: userDevice.timezone,
          notificationPermission: userDevice.notificationPermission,
          isActive: userDevice.isActive,
          storageUsedPct: userDevice.storageUsedPct,
          networkType: userDevice.networkType,
          pendingInterventions: userDevice.pendingInterventions,
          pendingTrees: userDevice.pendingTrees,
          syncSnapshot: userDevice.syncSnapshot,
          recentErrors: userDevice.recentErrors,
          lastSyncAt: userDevice.lastSyncAt,
          lastActiveAt: userDevice.lastActiveAt,
          createdAt: userDevice.createdAt,
          updatedAt: userDevice.updatedAt,
          userId: userDevice.userId,
          userUid: user.uid,
          userName: user.displayName,
          userEmail: user.email,
          userImage: user.image,
        })
        .from(userDevice)
        .innerJoin(user, eq(userDevice.userId, user.id))
        .where(
          and(
            inArray(userDevice.userId, memberIds),
            isNull(userDevice.deletedAt),
            gte(userDevice.lastActiveAt, activeSince()),
          ),
        )
        .orderBy(desc(userDevice.lastActiveAt)),
      this.getLatestAppBuild(),
    ]);

    const onlineThreshold = Date.now() - ONLINE_WINDOW_MINUTES * 60 * 1000;
    const seeInto = await this.fullyAdministered(viewerId, [...new Set(rows.map((r) => r.userId))]);

    const devices: ProjectDevice[] = rows.map((r) => {
      const lastActive = r.lastActiveAt ? new Date(r.lastActiveAt).getTime() : 0;
      const detail = seeInto.has(r.userId);
      return {
        uid: r.uid,
        deviceName: r.deviceName,
        deviceModel: r.deviceModel,
        deviceOs: r.deviceOs,
        osVersion: r.osVersion,
        appVersion: r.appVersion,
        appBuild: r.appBuild,
        locale: r.locale,
        timezone: r.timezone,
        notificationPermission: r.notificationPermission,
        isActive: r.isActive,
        online: r.isActive && lastActive >= onlineThreshold,
        // A device that never reported a build is not assumed outdated.
        needsUpdate:
          latest.build !== null &&
          r.appBuild !== null &&
          r.appBuild < latest.build,
        storageUsedPct: r.storageUsedPct,
        networkType: r.networkType,
        pendingInterventions: r.pendingInterventions,
        pendingTrees: r.pendingTrees,
        // Device-wide, so only for a viewer who manages all of the member's
        // projects (see fullyAdministered). Null reads like an older app build.
        syncSnapshot: detail ? r.syncSnapshot ?? null : null,
        recentErrors: detail ? r.recentErrors ?? null : null,
        lastSyncAt: r.lastSyncAt,
        lastActiveAt: r.lastActiveAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        user: {
          uid: r.userUid,
          name: r.userName,
          email: r.userEmail,
          image: r.userImage,
          role: roleByUserId.get(r.userId) ?? 'contributor',
        },
      };
    });

    const stats: ProjectDeviceStats = {
      members: members.length,
      total: devices.length,
      online: devices.filter((d) => d.online).length,
      notificationsEnabled: devices.filter(
        (d) => d.notificationPermission && d.isActive,
      ).length,
      inactive: devices.filter((d) => !d.isActive).length,
      ios: devices.filter((d) => d.deviceOs === 'ios').length,
      android: devices.filter((d) => d.deviceOs === 'android').length,
      needsUpdate: devices.filter((d) => d.needsUpdate).length,
      pendingSync: devices.reduce(
        (sum, d) => sum + (d.pendingInterventions ?? 0),
        0,
      ),
      // Only devices running an app build that reports the snapshot
      // contribute. An older build counts as nothing here, the same way it
      // counts as nothing in pendingSync.
      draftsPending: devices.reduce(
        (sum, d) => sum + (d.syncSnapshot?.drafts ?? 0),
        0,
      ),
      fixRequired: devices.reduce(
        (sum, d) => sum + (d.syncSnapshot?.fixRequired ?? 0),
        0,
      ),
    };

    return {
      devices,
      stats,
      latestAppBuild: latest.build,
      latestAppVersion: latest.version,
    };
  }

  // Marks a device active or inactive. An inactive device stays in the list but
  // stops being a push target, which is what "revoke" means here: we cannot
  // reach into the phone, only stop addressing it.
  //
  // This does not survive the device's next app open: registration sends
  // isActive and the mobile app always sends true. The dashboard copy says so.
  // Making it stick needs a separate column the client cannot write.
  async setDeviceActive(
    projectId: number,
    deviceUid: string,
    isActive: boolean,
    actorUserId: number,
  ) {
    const members = await this.getProjectMembers(projectId);
    const memberIds = members.map((m) => m.userId);

    if (memberIds.length === 0) {
      throw new NotFoundException({
        message: 'Device not found in this project',
        code: 'device_not_found',
      });
    }
    await this.assertMayActOnDevice(projectId, deviceUid, actorUserId);

    // Scoped to project members so an admin cannot touch a device outside the
    // project they have rights on.
    const updated = await this.drizzle.db
      .update(userDevice)
      .set({ isActive, updatedAt: new Date() })
      .where(
        and(
          eq(userDevice.uid, deviceUid),
          inArray(userDevice.userId, memberIds),
          isNull(userDevice.deletedAt),
        ),
      )
      .returning({ uid: userDevice.uid, isActive: userDevice.isActive });

    if (updated.length === 0) {
      throw new NotFoundException({
        message: 'Device not found in this project',
        code: 'device_not_found',
      });
    }

    // Not audited: auditEntityEnum has no 'device' value, so this needs an
    // ALTER TYPE migration of its own. Worth doing if device revokes need an
    // audit trail.

    return {
      message: isActive ? 'Device reactivated' : 'Device deactivated',
      statusCode: 200,
      error: null,
      data: updated[0],
      code: 'device_updated',
    };
  }

  // Removes a device from the project's fleet for good.
  //
  // Soft delete, like everything else in this schema, and the FCM token goes
  // with it so no later send can address the phone. Scoped to project
  // members for the same reason setDeviceActive is: an admin of one project
  // must not reach a device outside it.
  //
  // This is not a revoke. If the app is still installed and someone opens it,
  // registration upserts the same `device_id` row and clears `deletedAt`, so
  // the device comes back. That is the right outcome -- a live phone belongs in
  // the fleet -- and it makes this safe to use on the reinstall leftovers it
  // is meant for, since those never open again.
  async removeDevice(projectId: number, deviceUid: string, actorUserId: number) {
    const members = await this.getProjectMembers(projectId);
    const memberIds = members.map((m) => m.userId);

    if (memberIds.length === 0) {
      throw new NotFoundException({
        message: 'Device not found in this project',
        code: 'device_not_found',
      });
    }
    await this.assertMayActOnDevice(projectId, deviceUid, actorUserId);

    const removed = await this.drizzle.db
      .update(userDevice)
      .set({ deletedAt: new Date(), fcmToken: null, updatedAt: new Date() })
      .where(
        and(
          eq(userDevice.uid, deviceUid),
          inArray(userDevice.userId, memberIds),
          isNull(userDevice.deletedAt),
        ),
      )
      .returning({ uid: userDevice.uid });

    if (removed.length === 0) {
      throw new NotFoundException({
        message: 'Device not found in this project',
        code: 'device_not_found',
      });
    }

    this.logger.log(
      `Device ${deviceUid} removed from project ${projectId} by user ${actorUserId}`,
    );

    // Not audited, same reason as setDeviceActive: auditEntityEnum has no
    // 'device' value and adding one needs an ALTER TYPE migration.

    return {
      message: 'Device removed',
      statusCode: 200,
      error: null,
      data: removed[0],
      code: 'device_removed',
    };
  }

  // The members a message is for. 'fleet' is the whole team, and everyone gets
  // it in the app, whether or not a push can reach them. 'selected' is the
  // people behind the chosen devices.
  private async resolveAudience(dto: SendDeviceNotificationDto, memberIds: number[]): Promise<number[]> {
    if (dto.recipients === 'fleet') return memberIds;
    const rows = await this.drizzle.db
      .selectDistinct({ userId: userDevice.userId })
      .from(userDevice)
      .where(
        and(
          inArray(userDevice.uid, dto.deviceUids ?? []),
          inArray(userDevice.userId, memberIds),
          isNull(userDevice.deletedAt),
        ),
      );
    return rows.map((r) => r.userId);
  }

  // The devices of those members that a push can reach.
  private async resolveTargetDevices(
    dto: SendDeviceNotificationDto,
    memberIds: number[],
  ): Promise<TargetDevice[]> {
    const baseWhere = [
      inArray(userDevice.userId, memberIds),
      isNull(userDevice.deletedAt),
      eq(userDevice.isActive, true),
      eq(userDevice.notificationPermission, true),
      // Same window as the list. A device the dashboard does not show must not
      // be counted in "sent to N devices" either, and an abandoned install's
      // FCM token is dead anyway.
      gte(userDevice.lastActiveAt, activeSince()),
    ];

    // 'selected' still requires the device to be reachable. Sending to a device
    // with notifications switched off would report a delivery that cannot
    // happen.
    const where =
      dto.recipients === 'selected'
        ? and(...baseWhere, inArray(userDevice.uid, dto.deviceUids ?? []))
        : and(...baseWhere);

    return this.drizzle.db
      .select({
        userId: userDevice.userId,
        fcmToken: userDevice.fcmToken,
      })
      .from(userDevice)
      .where(where);
  }

  // Records a message in the in-app list of everyone it is for, and pushes it
  // to those of their devices that can get one.
  //
  // One notifications row per *user*, not per device: that table also backs the
  // in-app list, so a user with two phones would otherwise see the same message
  // twice. Push targeting is still per device, and every row in a send shares a
  // batchId so the send can be traced.
  async sendNotification(
    projectId: number,
    dto: SendDeviceNotificationDto,
    actorUserId: number,
  ) {
    const members = await this.getProjectMembers(projectId);
    if (members.length === 0) {
      return this.noRecipientsResponse('No project members to notify');
    }

    if (dto.recipients === 'selected' && (dto.deviceUids ?? []).length === 0) {
      throw new BadRequestException({
        message: 'No devices selected',
        code: 'no_devices_selected',
      });
    }

    const audience = await this.resolveAudience(dto, members.map((m) => m.userId));
    if (audience.length === 0) {
      return this.noRecipientsResponse('These devices are no longer in this project');
    }
    const targets = await this.resolveTargetDevices(dto, audience);

    const now = new Date();
    const batchId = generateUid('batch');
    const rows = audience.map((userId) => ({
      uid: generateUid('noti'),
      userId,
      type: 'system' as const,
      title: dto.title,
      message: dto.message,
      priority: dto.priority || 'normal',
      category: 'device',
      deliveryMethod: 'push',
      batchId,
      sentAt: now,
    }));

    let firstId: number;
    try {
      firstId = await this.drizzle.db.transaction(async (tx) => {
        const ids: { id: number }[] = [];
        // In parts, because Postgres takes 65535 values per statement.
        for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) {
          ids.push(
            ...(await tx
              .insert(notifications)
              .values(rows.slice(i, i + ROWS_PER_INSERT))
              .returning({ id: notifications.id })),
          );
        }
        return ids[0].id;
      });
    } catch (error) {
      this.logger.error('Failed to record device notification', error);
      throw new InternalServerErrorException({
        message: 'Failed to send notification',
        code: 'notification_send_failed',
      });
    }

    // isFcmToken also drops OneSignal ids left by app builds from before the
    // move to Firebase, so those devices count as in-app only below.
    const uidOf = new Map(rows.map((r) => [r.userId, r.uid]));
    const reachable = targets.filter((t) => isFcmToken(t.fcmToken));

    // Push is attempted after the rows exist, so an FCM outage still
    // leaves the message in the in-app list. PushService never throws.
    const push = await this.pushService.send(
      reachable.map((t) => ({
        token: t.fcmToken as string,
        data: { notificationUid: uidOf.get(t.userId) as string },
      })),
      {
        title: dto.title,
        message: dto.message,
        priority: dto.priority || 'normal',
        data: { category: 'device', batchId },
      },
    );

    const accepted = new Set(push.acceptedTokens);
    const pushedUserIds = [
      ...new Set(reachable.filter((t) => accepted.has(t.fcmToken as string)).map((t) => t.userId)),
    ];
    if (pushedUserIds.length > 0) {
      await this.markBatchDelivered(batchId, pushedUserIds, now);
    }

    if (push.invalidTokens.length > 0) {
      await this.clearInvalidFcmTokens(push.invalidTokens);
    }

    // Fire-and-forget so the audit write never delays the response.
    this.auditService.log('notifications', {
      action: 'create',
      entityId: firstId,
      entityUid: batchId,
      userId: actorUserId,
      projectId,
      newValues: {
        title: dto.title,
        recipients: dto.recipients,
        priority: dto.priority || 'normal',
        devicesTargeted: targets.length,
        usersNotified: rows.length,
        pushAccepted: push.accepted,
      },
    });

    const inAppOnly = rows.length - pushedUserIds.length;
    const data = {
      batchId,
      // Devices we addressed.
      devicesTargeted: targets.length,
      // In-app notification rows written.
      usersNotified: rows.length,
      // Of those, the people no push went out to: notifications off, no phone
      // in use, or the push failed. They see the message when they open the
      // app or the dashboard.
      usersInAppOnly: inAppOnly,
      // Devices with no FCM token, so in-app only. Includes every device still
      // on an app build from before the move to Firebase.
      devicesWithoutPushId: targets.length - reachable.length,
      pushAccepted: push.accepted,
      pushConfigured: push.configured,
      pushError: push.error,
    };

    if (!push.configured) {
      return {
        message: `Saved in the app for ${rows.length} member(s). Push delivery is not configured on this server.`,
        statusCode: 201,
        error: null,
        data,
        code: 'notification_saved_no_push',
      };
    }

    // A push problem is not a failed request: the notification rows exist and
    // every recipient sees the message in the app. So these stay 201, like the
    // no-push-configured case above, and say what happened in `code`. Calling
    // them 502 put a failure status on a body that also carried the counts the
    // dashboard needs, and only the body ever said so -- the wire said 201
    // either way.
    if (push.error) {
      // A send is chunked, so one chunk can fail after another succeeded.
      // Saying "push delivery failed" when most devices already have it sends
      // the admin off to resend something that mostly landed.
      const partial = push.accepted > 0;
      return {
        message: partial
          ? `Sent to ${push.accepted} device(s). The rest did not go out, and all ${rows.length} member(s) have it in the app.`
          : `Saved in the app for ${rows.length} member(s), but push delivery failed.`,
        statusCode: 201,
        error: push.error,
        data,
        code: partial ? 'notification_push_partial' : 'notification_push_failed',
      };
    }

    if (push.accepted === 0) {
      return {
        message: `Saved in the app for ${rows.length} member(s). None of them has a phone that can get a push right now.`,
        statusCode: 201,
        error: null,
        data,
        code: 'notification_in_app_only',
      };
    }

    return {
      message:
        `Sent to ${push.accepted} device(s).` +
        (inAppOnly > 0 ? ` ${inAppOnly} member(s) have it in the app only.` : ''),
      statusCode: 201,
      error: null,
      data,
      code: 'notification_sent',
    };
  }

  // Nothing was sent and nothing failed, so this is a 200 carrying a reason.
  //
  // The data block has to name every key of a normal send. The dashboard picks
  // its wording by reading fields off it, so a short payload reads as an
  // ordinary success and the reason in `message` is lost.
  private noRecipientsResponse(message: string) {
    return {
      message,
      statusCode: 200,
      error: null,
      data: {
        batchId: null,
        devicesTargeted: 0,
        usersNotified: 0,
        usersInAppOnly: 0,
        devicesWithoutPushId: 0,
        pushAccepted: 0,
        pushConfigured: this.pushService.isConfigured,
        pushError: null,
      },
      code: 'no_recipients',
    };
  }

  private async markBatchDelivered(batchId: string, userIds: number[], sentAt: Date) {
    try {
      await this.drizzle.db
        .update(notifications)
        .set({ deliveredAt: sentAt })
        .where(and(eq(notifications.batchId, batchId), inArray(notifications.userId, userIds)));
    } catch (error) {
      // Cosmetic. The message is already recorded and pushed.
      this.logger.warn(`Could not stamp deliveredAt for batch ${batchId}`, error);
    }
  }

  // FCM reported these tokens as unregistered or invalid, which means the
  // install is gone. Clearing them stops every later send from retrying a dead
  // target.
  async clearInvalidFcmTokens(fcmTokens: string[]) {
    try {
      await this.drizzle.db
        .update(userDevice)
        .set({ fcmToken: null, updatedAt: new Date() })
        .where(inArray(userDevice.fcmToken, fcmTokens));
      this.logger.log(
        `Cleared ${fcmTokens.length} FCM token(s) rejected as invalid`,
      );
    } catch (error) {
      this.logger.warn('Could not clear invalid FCM tokens', error);
    }
  }
}
