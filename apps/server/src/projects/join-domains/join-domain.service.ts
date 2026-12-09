import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { DrizzleService } from '../../database/drizzle.service';
import {
  project,
  projectJoinDomain,
  projectMember,
  user,
  workspace,
  workspaceMember,
} from '../../database/schema';
import { generateUid } from '../../util/uidGenerator';
import { UserCacheService } from '../../cache/user-cache.service';
import { AuditService } from '../../audit/audit.service';
import {
  MAX_JOIN_DOMAINS_PER_PROJECT,
  emailDomainOf,
  isEligibleForDomainJoin,
  normalizeJoinDomain,
} from './join-domain.util';
import { JoinDomainReviewFilter } from './join-domain.dto';

// Postgres unique_violation. Two projects racing for the same domain, or a
// rejected domain approved again after another project took it, both end here.
const UNIQUE_VIOLATION = '23505';

export interface DomainJoinMatch {
  projectUid: string;
  projectName: string;
  projectImage: string | null;
  projectDescription: string | null;
  workspaceUid: string;
  workspaceName: string;
  domain: string;
  memberCount: number;
}

@Injectable()
export class JoinDomainService {
  private readonly logger = new Logger(JoinDomainService.name);

  constructor(
    private readonly drizzleService: DrizzleService,
    private readonly userCacheService: UserCacheService,
    private readonly auditService: AuditService,
  ) {}

  private get db() {
    return this.drizzleService.db;
  }

  // ---------------------------------------------------------------------------
  // Project owners and admins
  // ---------------------------------------------------------------------------

  async listForProject(projectId: number) {
    return this.db
      .select({
        uid: projectJoinDomain.uid,
        domain: projectJoinDomain.domain,
        status: projectJoinDomain.status,
        reviewNote: projectJoinDomain.reviewNote,
        reviewedAt: projectJoinDomain.reviewedAt,
        createdAt: projectJoinDomain.createdAt,
      })
      .from(projectJoinDomain)
      .where(and(eq(projectJoinDomain.projectId, projectId), isNull(projectJoinDomain.deletedAt)))
      .orderBy(asc(projectJoinDomain.createdAt));
  }

  async addToProject(projectId: number, userId: number, rawDomain: string) {
    const normalized = normalizeJoinDomain(rawDomain);
    if (normalized.ok === false) {
      throw new BadRequestException(
        normalized.reason === 'public_email_domain'
          ? {
            message: 'Public email providers like Gmail or Outlook cannot be used. Add your organization\'s own domain.',
            code: 'public_email_domain',
          }
          : { message: 'This is not a valid email domain. Use the form "school.org".', code: 'invalid_domain' },
      );
    }
    const domain = normalized.domain;

    const existing = await this.db
      .select({ projectId: projectJoinDomain.projectId, status: projectJoinDomain.status })
      .from(projectJoinDomain)
      .where(and(eq(projectJoinDomain.domain, domain), isNull(projectJoinDomain.deletedAt)));

    const ownRow = existing.find((r) => r.projectId === projectId);
    if (ownRow && ownRow.status !== 'rejected') {
      throw new ConflictException({ message: 'This domain is already on the list.', code: 'domain_already_added' });
    }
    if (existing.some((r) => r.projectId !== projectId && r.status !== 'rejected')) {
      throw new ConflictException({
        message: 'This domain is already used by another project. Contact support if it belongs to you.',
        code: 'domain_in_use',
      });
    }

    const [{ live }] = await this.db
      .select({ live: sql<number>`count(*)::int` })
      .from(projectJoinDomain)
      .where(and(
        eq(projectJoinDomain.projectId, projectId),
        isNull(projectJoinDomain.deletedAt),
        inArray(projectJoinDomain.status, ['pending', 'approved']),
      ));
    if (live >= MAX_JOIN_DOMAINS_PER_PROJECT) {
      throw new BadRequestException({
        message: `A project can have at most ${MAX_JOIN_DOMAINS_PER_PROJECT} domains.`,
        code: 'too_many_domains',
      });
    }

    // A rejected row for this project and domain is replaced, not kept beside a
    // new one: the list shows one line per domain.
    if (ownRow) {
      await this.db
        .update(projectJoinDomain)
        .set({ deletedAt: new Date() })
        .where(and(
          eq(projectJoinDomain.projectId, projectId),
          eq(projectJoinDomain.domain, domain),
          isNull(projectJoinDomain.deletedAt),
        ));
    }

    let row: typeof projectJoinDomain.$inferSelect;
    try {
      [row] = await this.db
        .insert(projectJoinDomain)
        .values({ uid: generateUid('jdom'), projectId, domain, requestedById: userId })
        .returning();
    } catch (error) {
      if (error?.code === UNIQUE_VIOLATION) {
        throw new ConflictException({
          message: 'This domain is already used by another project. Contact support if it belongs to you.',
          code: 'domain_in_use',
        });
      }
      throw error;
    }

    this.auditService.log('project', {
      action: 'update',
      entityId: projectId,
      userId,
      projectId,
      newValues: { joinDomainRequested: domain, joinDomainUid: row.uid },
      source: 'web',
    });

    return {
      uid: row.uid,
      domain: row.domain,
      status: row.status,
      reviewNote: row.reviewNote,
      reviewedAt: row.reviewedAt,
      createdAt: row.createdAt,
    };
  }

  async removeFromProject(projectId: number, userId: number, domainUid: string) {
    const [row] = await this.db
      .update(projectJoinDomain)
      .set({ deletedAt: new Date() })
      .where(and(
        eq(projectJoinDomain.uid, domainUid),
        eq(projectJoinDomain.projectId, projectId),
        isNull(projectJoinDomain.deletedAt),
      ))
      .returning({ uid: projectJoinDomain.uid, domain: projectJoinDomain.domain });

    if (!row) {
      throw new NotFoundException({ message: 'Domain not found.', code: 'domain_not_found' });
    }

    this.auditService.log('project', {
      action: 'update',
      entityId: projectId,
      userId,
      projectId,
      oldValues: { joinDomain: row.domain, joinDomainUid: row.uid },
      newValues: { joinDomainRemoved: row.domain },
      source: 'web',
    });

    return { uid: row.uid, removed: true };
  }

  // ---------------------------------------------------------------------------
  // Superadmins
  // ---------------------------------------------------------------------------

  async listForReview(filter: JoinDomainReviewFilter = 'pending') {
    const requester = alias(user, 'requester');

    const conditions = [isNull(projectJoinDomain.deletedAt), isNull(project.deletedAt)];
    if (filter !== 'all') conditions.push(eq(projectJoinDomain.status, filter));

    return this.db
      .select({
        uid: projectJoinDomain.uid,
        domain: projectJoinDomain.domain,
        status: projectJoinDomain.status,
        reviewNote: projectJoinDomain.reviewNote,
        reviewedAt: projectJoinDomain.reviewedAt,
        createdAt: projectJoinDomain.createdAt,
        projectUid: project.uid,
        projectName: project.name,
        workspaceUid: workspace.uid,
        workspaceName: workspace.name,
        requestedByName: requester.displayName,
        requestedByEmail: requester.email,
      })
      .from(projectJoinDomain)
      .innerJoin(project, eq(projectJoinDomain.projectId, project.id))
      .innerJoin(workspace, eq(project.workspaceId, workspace.id))
      .leftJoin(requester, eq(projectJoinDomain.requestedById, requester.id))
      .where(and(...conditions))
      // Oldest pending request first, so nothing waits forever at the bottom.
      .orderBy(filter === 'pending' ? asc(projectJoinDomain.createdAt) : desc(projectJoinDomain.createdAt))
      .limit(500);
  }

  async review(domainUid: string, reviewerId: number, decision: 'approve' | 'reject', note?: string) {
    const [current] = await this.db
      .select({ id: projectJoinDomain.id, projectId: projectJoinDomain.projectId, status: projectJoinDomain.status, domain: projectJoinDomain.domain })
      .from(projectJoinDomain)
      .where(and(eq(projectJoinDomain.uid, domainUid), isNull(projectJoinDomain.deletedAt)));

    if (!current) {
      throw new NotFoundException({ message: 'Domain request not found.', code: 'domain_not_found' });
    }

    const status = decision === 'approve' ? 'approved' : 'rejected';
    let row: typeof projectJoinDomain.$inferSelect;
    try {
      [row] = await this.db
        .update(projectJoinDomain)
        .set({
          status,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
          reviewNote: note?.trim() || null,
        })
        .where(eq(projectJoinDomain.id, current.id))
        .returning();
    } catch (error) {
      // Approving a rejected row while another project holds the same domain.
      if (error?.code === UNIQUE_VIOLATION) {
        throw new ConflictException({
          message: 'Another project already holds this domain. Reject that one first.',
          code: 'domain_in_use',
        });
      }
      throw error;
    }

    this.auditService.log('project', {
      action: 'update',
      entityId: current.projectId,
      userId: reviewerId,
      projectId: current.projectId,
      oldValues: { joinDomain: current.domain, status: current.status },
      newValues: { joinDomain: current.domain, status, reviewNote: row.reviewNote },
      source: 'web',
    });

    return {
      uid: row.uid,
      domain: row.domain,
      status: row.status,
      reviewNote: row.reviewNote,
      reviewedAt: row.reviewedAt,
    };
  }

  // ---------------------------------------------------------------------------
  // Users not on a team yet
  // ---------------------------------------------------------------------------

  /**
   * The project this user may join through their email domain, or null. All
   * the eligibility rules live here, so web and mobile only ask and render.
   *
   * The web dashboard asks once per session for every signed-in user, so the
   * cheapest test that rules most people out (membership of a real project)
   * runs first. Everything is read fresh rather than from the cached request
   * user, whose primary project can lag a join by the cache TTL.
   */
  async findMatch(userId: number): Promise<DomainJoinMatch | null> {
    // Personal projects do not count: the mobile app makes one on its own when
    // it syncs data that has no project. See isEligibleForDomainJoin.
    const [{ realProjects }] = await this.db
      .select({ realProjects: sql<number>`count(*)::int` })
      .from(projectMember)
      .innerJoin(project, eq(projectMember.projectId, project.id))
      .where(and(
        eq(projectMember.userId, userId),
        isNull(projectMember.deletedAt),
        isNull(project.deletedAt),
        eq(project.isPersonal, false),
      ));
    if (realProjects > 0) return null;

    const [{ managedWorkspaces }] = await this.db
      .select({ managedWorkspaces: sql<number>`count(*)::int` })
      .from(workspaceMember)
      .innerJoin(workspace, eq(workspaceMember.workspaceId, workspace.id))
      .where(and(
        eq(workspaceMember.userId, userId),
        inArray(workspaceMember.role, ['owner', 'admin']),
        eq(workspaceMember.status, 'active'),
        isNull(workspace.deletedAt),
      ));

    if (!isEligibleForDomainJoin({ realProjectCount: realProjects, managesWorkspace: managedWorkspaces > 0 })) {
      return null;
    }

    const [me] = await this.db
      .select({ email: user.email })
      .from(user)
      .where(and(eq(user.id, userId), isNull(user.deletedAt)));
    if (!me) return null;

    const domain = emailDomainOf(me.email);
    if (!domain) return null;

    const [match] = await this.db
      .select({
        projectId: project.id,
        projectUid: project.uid,
        projectName: project.name,
        projectImage: project.image,
        projectDescription: project.description,
        workspaceUid: workspace.uid,
        workspaceName: workspace.name,
        domain: projectJoinDomain.domain,
      })
      .from(projectJoinDomain)
      .innerJoin(project, eq(projectJoinDomain.projectId, project.id))
      .innerJoin(workspace, eq(project.workspaceId, workspace.id))
      .where(and(
        eq(projectJoinDomain.domain, domain),
        eq(projectJoinDomain.status, 'approved'),
        isNull(projectJoinDomain.deletedAt),
        isNull(project.deletedAt),
        eq(project.isActive, true),
        eq(project.status, 'active'),
        isNull(workspace.deletedAt),
        eq(workspace.isActive, true),
      ))
      .limit(1);
    if (!match) return null;

    // Someone an admin removed keeps a soft-deleted row. They are not offered
    // the same project again.
    const [removed] = await this.db
      .select({ id: projectMember.id })
      .from(projectMember)
      .where(and(eq(projectMember.projectId, match.projectId), eq(projectMember.userId, userId)))
      .limit(1);
    if (removed) return null;

    const [{ memberCount }] = await this.db
      .select({ memberCount: sql<number>`count(*)::int` })
      .from(projectMember)
      .where(and(
        eq(projectMember.projectId, match.projectId),
        isNull(projectMember.deletedAt),
        eq(projectMember.status, 'active'),
      ));

    return {
      projectUid: match.projectUid,
      projectName: match.projectName,
      projectImage: match.projectImage,
      projectDescription: match.projectDescription,
      workspaceUid: match.workspaceUid,
      workspaceName: match.workspaceName,
      domain: match.domain,
      memberCount,
    };
  }

  /**
   * One-click join. Re-runs every check in `findMatch`, so a stale card or a
   * hand-made request cannot join a project the user is not offered. The new
   * member is a contributor with access to all sites, like every other join.
   */
  async join(userId: number, projectUid: string, source: 'web' | 'mobile' = 'web') {
    const match = await this.findMatch(userId);
    if (!match || match.projectUid !== projectUid) {
      throw new ForbiddenException({
        message: 'You cannot join this project with your email address.',
        code: 'domain_join_not_available',
      });
    }

    const [target] = await this.db
      .select({ projectId: project.id, workspaceId: workspace.id })
      .from(project)
      .innerJoin(workspace, eq(project.workspaceId, workspace.id))
      .where(eq(project.uid, projectUid));

    const now = new Date();
    const membership = await this.db.transaction(async (tx) => {
      await tx
        .insert(workspaceMember)
        .values({
          uid: generateUid('workmem'),
          workspaceId: target.workspaceId,
          userId,
          role: 'member',
          status: 'active',
          joinedAt: now,
        })
        .onConflictDoNothing({ target: [workspaceMember.workspaceId, workspaceMember.userId] });

      const [inserted] = await tx
        .insert(projectMember)
        .values({
          uid: generateUid('projmem'),
          projectId: target.projectId,
          userId,
          projectRole: 'contributor',
          status: 'active',
          joinedAt: now,
          siteAccess: 'all_sites',
          restrictedSites: [],
          joinSource: 'domain',
        })
        // A double tap can race two joins past `findMatch`. The second one finds
        // the row already there and changes nothing.
        .onConflictDoNothing({ target: [projectMember.projectId, projectMember.userId] })
        .returning({ id: projectMember.id, uid: projectMember.uid });

      await tx
        .update(user)
        .set({ primaryProjectUid: match.projectUid, primaryWorkspaceUid: match.workspaceUid })
        .where(eq(user.id, userId));

      return inserted ?? null;
    });

    const [me] = await this.db.select({ auth0Id: user.auth0Id }).from(user).where(eq(user.id, userId));
    if (me) await this.userCacheService.invalidateUser({ auth0Id: me.auth0Id });

    if (membership) {
      this.auditService.log('project_member', {
        action: 'create',
        entityId: membership.id,
        entityUid: membership.uid,
        userId,
        projectId: target.projectId,
        workspaceId: target.workspaceId,
        newValues: { projectName: match.projectName, role: 'contributor', joinSource: 'domain', domain: match.domain },
        source,
      });
      this.logger.log(`User ${userId} joined project ${match.projectUid} through domain ${match.domain}`);
    }

    return {
      message: `You have joined ${match.projectName}`,
      statusCode: 200,
      error: null,
      code: 'domain_join_accepted',
      data: {
        projectUid: match.projectUid,
        projectName: match.projectName,
        workspaceUid: match.workspaceUid,
        projectRole: 'contributor',
      },
    };
  }
}
