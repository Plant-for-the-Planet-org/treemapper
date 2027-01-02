// src/organizations/organizations.service.ts
import { Injectable, ConflictException, NotFoundException, BadRequestException, InternalServerErrorException, ForbiddenException, Logger } from '@nestjs/common';
import { eq, and, or, desc, asc, isNull, inArray, sql } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { CreateNewWorkspaceDto } from './dto/create-organization.dto';
import { OrganizationResponseDto, SelectOrganizationDto } from './dto/organization-response.dto';
import { UpdateWorkspaceDto } from './dto/update-workspace.dto';
import { project, projectMember, site, user, workspace, workspaceMember, DEFAULT_WORKSPACE_SETTINGS, WorkspaceSettings } from '../database/schema/index';
import { DrizzleService } from 'src/database/drizzle.service';
import { safeAreaSqm } from 'src/database/geo-area';
import { generateUid } from 'src/util/uidGenerator';
import { UserCacheService } from 'src/cache/user-cache.service';
import { CACHE_KEYS, CACHE_TTL } from 'src/cache/cache-keys';
import { User } from 'src/users/entities/user.entity';
import { ProjectCacheService } from 'src/cache/project-cache.service';
import { AuditService } from 'src/audit/audit.service';
import { diffApprovalSettings } from '../approval-board/approval.util';

type WorkspaceSettingsPatch = Omit<Partial<WorkspaceSettings>, 'notifications' | 'approvalSettings'> & {
  notifications?: Partial<WorkspaceSettings['notifications']>;
  approvalSettings?: {
    sources?: Partial<WorkspaceSettings['approvalSettings']['sources']>;
    siteApprovalRequired?: boolean;
  };
};

const IMPERSONATION_TTL_MS = 30 * 60 * 1000;

const withoutUndefined = <T extends object>(value: T): Partial<T> =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;


/** Workspaces the code identifies by slug. */
const RESERVED_WORKSPACE_SLUGS = ['platform-projects', 'private-projects'];
@Injectable()
export class WorkspaceService {
  private readonly logger = new Logger(WorkspaceService.name);

  constructor(
    private readonly drizzle: DrizzleService,
    private userCacheService: UserCacheService,
    private projectCacheService: ProjectCacheService,
    private readonly auditService: AuditService,
  ) { }


  async createNewWorkspace(createWorkspaceDto: CreateNewWorkspaceDto, userId: number): Promise<Boolean> {
    const slug = await this.generateUniqueSlug(createWorkspaceDto.name)
    try {
      const result = await this.drizzle.db.transaction(async (tx) => {
        const workspaceInsResult = await tx
          .insert(workspace)
          .values({
            uid: generateUid('work'),
            name: createWorkspaceDto.name,
            slug: slug,
            createdById: userId,
            type: (['platform', 'private', 'development', 'premium'].includes(createWorkspaceDto.type)
              ? createWorkspaceDto.type
              : 'private') as 'platform' | 'private' | 'development' | 'premium'
          })
          .returning();

        if (!Array.isArray(workspaceInsResult) || workspaceInsResult.length === 0) {
          throw new BadRequestException('Failed to create organization');
        }
        await tx
          .insert(workspaceMember)
          .values({
            uid: generateUid('workmem'),
            workspaceId: workspaceInsResult[0].id,
            userId: userId,
            role: 'owner',
            status: 'active',
            joinedAt: new Date(),
          });

        this.auditService.log('workspace', {
          action: 'create',
          entityId: workspaceInsResult[0].id,
          entityUid: workspaceInsResult[0].uid,
          userId,
          workspaceId: workspaceInsResult[0].id,
          newValues: { name: workspaceInsResult[0].name, slug: workspaceInsResult[0].slug, type: workspaceInsResult[0].type },
          source: 'web',
        });

        return true;
      });
      return result;
    } catch (error) {
      return error
    }
  }


  async setPrimaryWorkspaceAndProject(createOrgDto: SelectOrganizationDto, userData: User): Promise<any> {
    try {
      await this.drizzle.db.transaction(async (tx) => {
        const [existingWorkspace] = await tx
          .select({ id: workspace.id })
          .from(workspace)
          .where(eq(workspace.uid, createOrgDto.workspaceUid))
          .limit(1);
        if (!existingWorkspace) {
          throw new NotFoundException('Workspace not found');
        }

        const [workspaceMembership] = await tx
          .select({ id: workspaceMember.id })
          .from(workspaceMember)
          .where(
            and(
              eq(workspaceMember.workspaceId, existingWorkspace.id),
              eq(workspaceMember.userId, userData.id),
              eq(workspaceMember.status, 'active'),
            ),
          )
          .limit(1);
        if (!workspaceMembership) {
          throw new ForbiddenException('Active workspace membership required');
        }

        const [existingProject] = await tx
          .select({ id: project.id })
          .from(project)
          .where(
            and(
              eq(project.uid, createOrgDto.projectUid),
              eq(project.workspaceId, existingWorkspace.id),
              isNull(project.deletedAt),
            ),
          )
          .limit(1);
        if (!existingProject) {
          throw new NotFoundException('Project not found in workspace');
        }

        await tx.update(user)
          .set({ primaryWorkspaceUid: createOrgDto.workspaceUid, primaryProjectUid: createOrgDto.projectUid })
          .where(eq(user.id, userData.id))
        await this.userCacheService.refreshAuthUser({
          ...userData,
          primaryWorkspaceUid: createOrgDto.workspaceUid,
          primaryProjectUid: createOrgDto.projectUid
        });
      });
      return { success: true };
    } catch (error) {
      throw error;
    }
  }

  // Used by the workspace-settings switcher: an admin/owner changes which
  // workspace they are managing, so we move their primary workspace too.
  // We keep the primary project consistent with the new workspace by picking
  // a project they belong to in it (falling back to any project in it).
  async setPrimaryWorkspace(workspaceUid: string, userData: User): Promise<any> {
    try {
      await this.drizzle.db.transaction(async (tx) => {
        const [existingWorkspace] = await tx
          .select({ id: workspace.id })
          .from(workspace)
          .where(eq(workspace.uid, workspaceUid))
          .limit(1);
        if (!existingWorkspace) {
          throw new NotFoundException('Workspace not found');
        }

        const [membership] = await tx
          .select({ role: workspaceMember.role })
          .from(workspaceMember)
          .where(
            and(
              eq(workspaceMember.workspaceId, existingWorkspace.id),
              eq(workspaceMember.userId, userData.id),
              eq(workspaceMember.status, 'active'),
            ),
          )
          .limit(1);
        if (!membership || (membership.role !== 'admin' && membership.role !== 'owner')) {
          throw new ForbiddenException('Workspace admin or owner access required');
        }

        const [memberProject] = await tx
          .select({ uid: project.uid })
          .from(project)
          .innerJoin(projectMember, eq(projectMember.projectId, project.id))
          .where(
            and(
              eq(project.workspaceId, existingWorkspace.id),
              isNull(project.deletedAt),
              eq(projectMember.userId, userData.id),
              eq(projectMember.status, 'active'),
              isNull(projectMember.deletedAt),
            ),
          )
          .limit(1);

        let primaryProjectUid: string | null = memberProject?.uid ?? null;
        if (!primaryProjectUid) {
          const [anyProject] = await tx
            .select({ uid: project.uid })
            .from(project)
            .where(
              and(
                eq(project.workspaceId, existingWorkspace.id),
                isNull(project.deletedAt),
              ),
            )
            .limit(1);
          primaryProjectUid = anyProject?.uid ?? null;
        }

        await tx.update(user)
          .set({ primaryWorkspaceUid: workspaceUid, primaryProjectUid })
          .where(eq(user.id, userData.id));
        await this.userCacheService.refreshAuthUser({
          ...userData,
          primaryWorkspaceUid: workspaceUid,
          primaryProjectUid,
        });
      });
      return { success: true };
    } catch (error) {
      throw error;
    }
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    let baseSlug = name
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '') // Remove special characters
      .replace(/\s+/g, '-') // Replace spaces with hyphens
      .replace(/--+/g, '-') // Replace multiple hyphens with single
      .replace(/^-|-$/g, ''); // Remove leading/trailing hyphens

    if (!baseSlug) {
      throw new BadRequestException('Organization name must contain valid characters for slug generation');
    }
    return baseSlug;
  }


  async cacheWorkspace() {
    try {
      const workspacesResult = await this.drizzle.db
        .select({
          uid: workspace.uid,
          id: workspace.id,
        })
        .from(workspace)

      if (workspacesResult.length === 0) {
        return "no workspaces found";
      }

      workspacesResult.forEach(async (workspaceData) => {
        await this.projectCacheService.refreshWorspaceId(workspaceData.uid, workspaceData.id);
      })
      return "success"
    } catch (error) {
      console.error('Error fetching user projects and workspaces:', error);
      return {
        message: 'Failed to fetch user projects and workspaces',
        statusCode: 500,
        error: error.message || "internal_server_error",
        data: null,
        code: 'user_projects_workspaces_fetch_failed',
      };
    }
  }


  async clearServerCache(userData: User) {
    try {
      await this.projectCacheService.clearServerCache();
      return "success"
    } catch (error) {
      console.error('Error fetching user projects and workspaces:', error);
      return {
        message: 'Failed to fetch user projects and workspaces',
        statusCode: 500,
        error: error.message || "internal_server_error",
        data: null,
        code: 'user_projects_workspaces_fetch_failed',
      };
    }
  }


  async getMyAdminWorkspaces(userId: number) {
    const results = await this.drizzle.db
      .select({
        uid: workspace.uid,
        name: workspace.name,
        slug: workspace.slug,
        role: workspaceMember.role,
      })
      .from(workspaceMember)
      .innerJoin(workspace, eq(workspaceMember.workspaceId, workspace.id))
      .where(
        and(
          eq(workspaceMember.userId, userId),
          eq(workspaceMember.status, 'active'),
        )
      );

    return results.filter(w => w.role === 'admin' || w.role === 'owner');
  }

  async findByUid(uid: string) {
    const result = await this.drizzle.db
      .select({
        id: workspace.id,
        uid: workspace.uid,
        name: workspace.name,
        slug: workspace.slug,
        type: workspace.type,
        description: workspace.description,
        image: workspace.image,
        primaryColor: workspace.primaryColor,
        secondaryColor: workspace.secondaryColor,
        email: workspace.email,
        phone: workspace.phone,
        website: workspace.website,
        address: workspace.address,
        isActive: workspace.isActive,
      })
      .from(workspace)
      .where(eq(workspace.uid, uid))
      .limit(1);

    if (result.length === 0) {
      throw new NotFoundException('Workspace not found');
    }
    return result[0];
  }

  async updateWorkspace(uid: string, data: UpdateWorkspaceDto, userId?: number) {
    if (data.slug !== undefined) {
      const [current] = await this.drizzle.db
        .select({ slug: workspace.slug })
        .from(workspace)
        .where(eq(workspace.uid, uid))
        .limit(1);
      if (!current) throw new NotFoundException('Workspace not found');
      if (data.slug !== current.slug) {
        // Code finds the platform and private workspaces by slug (project
        // creation, onboarding, the platform read-only rule), so neither may
        // be renamed away, and no other workspace may take one of the names.
        if (RESERVED_WORKSPACE_SLUGS.includes(current.slug) || RESERVED_WORKSPACE_SLUGS.includes(data.slug)) {
          throw new ForbiddenException({
            message: 'This workspace address is reserved and cannot be changed.',
            code: 'workspace_slug_reserved',
          });
        }
        const [taken] = await this.drizzle.db
          .select({ id: workspace.id })
          .from(workspace)
          .where(eq(workspace.slug, data.slug))
          .limit(1);
        if (taken) {
          throw new ConflictException({ message: 'That workspace address is already in use.', code: 'workspace_slug_taken' });
        }
      }
    }

    const result = await this.drizzle.db
      .update(workspace)
      .set(data)
      .where(eq(workspace.uid, uid))
      .returning({
        id: workspace.id,
        uid: workspace.uid,
        name: workspace.name,
        slug: workspace.slug,
        type: workspace.type,
        description: workspace.description,
        image: workspace.image,
        primaryColor: workspace.primaryColor,
        secondaryColor: workspace.secondaryColor,
        email: workspace.email,
        phone: workspace.phone,
        website: workspace.website,
        address: workspace.address,
        isActive: workspace.isActive,
      });

    if (result.length === 0) {
      throw new NotFoundException('Workspace not found');
    }

    this.auditService.log('workspace', {
      action: 'update',
      entityId: result[0].id,
      entityUid: result[0].uid,
      userId,
      workspaceId: result[0].id,
      newValues: { ...data },
      source: 'web',
    });

    return result[0];
  }

  async getWorkspaceMembers(uid: string) {
    const ws = await this.drizzle.db
      .select({ id: workspace.id })
      .from(workspace)
      .where(eq(workspace.uid, uid))
      .limit(1);

    if (ws.length === 0) {
      throw new NotFoundException('Workspace not found');
    }

    const members = await this.drizzle.db
      .select({
        memberUid: workspaceMember.uid,
        role: workspaceMember.role,
        status: workspaceMember.status,
        joinedAt: workspaceMember.joinedAt,
        lastActiveAt: workspaceMember.lastActiveAt,
        userUid: user.uid,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        displayName: user.displayName,
        image: user.image,
        slug: user.slug,
        type: user.type,
        country: user.country,
        isActive: user.isActive,
        primaryProjectUid: user.primaryProjectUid,
        primaryProjectName: project.name,
      })
      .from(workspaceMember)
      .innerJoin(user, eq(workspaceMember.userId, user.id))
      .leftJoin(project, eq(user.primaryProjectUid, project.uid))
      .where(eq(workspaceMember.workspaceId, ws[0].id));

    return members;
  }

  async findUsers() {
    try {
      const users = await this.drizzle.db
        .select({
          userUid: user.uid,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          displayName: user.displayName,
          image: user.image,
          slug: user.slug,
          type: user.type,
          country: user.country,
          isActive: user.isActive,
          locale: user.locale,
          primaryWorkspaceUid: user.primaryWorkspaceUid,
          primaryProjectUid: user.primaryProjectUid,
          workspaceName: workspace.name,
          primaryProjectName: project.name,
        })
        .from(user)
        .leftJoin(workspace, eq(user.primaryWorkspaceUid, workspace.uid))
        .leftJoin(project, eq(user.primaryProjectUid, project.uid));

      return users;

    } catch (error) {
      console.error('Error finding users:', error);
      throw error;
    }
  }

  async startImpersonation(person: string, userData: User) {
    if (!userData.primaryWorkspaceUid) {
      throw new BadRequestException('No primary workspace set on the requesting user');
    }

    const workspaceId = await this.projectCacheService.getWorkspaceId(userData.primaryWorkspaceUid);
    if (!workspaceId) {
      throw new NotFoundException('Workspace not found');
    }

    const personDetails = await this.drizzle.db
      .select()
      .from(user)
      .where(or(eq(user.uid, person), sql`lower(${user.email}) = lower(${person})`))
      .limit(1);

    if (personDetails.length === 0) {
      throw new NotFoundException('Target user not found');
    }

    const auditEntry = await this.auditService.createAuditLog('user', {
      action: 'impersonation',
      entityId: personDetails[0].id,
      entityUid: personDetails[0].uid,
      userId: userData.id,
      workspaceId: workspaceId,
      newValues: {
        phase: 'start',
        impersonatedEmail: personDetails[0].email,
        impersonatedBy: userData.email,
      },
      source: 'web',
    });

    if (!auditEntry) {
      throw new InternalServerErrorException('Failed to write impersonation audit log; impersonation aborted');
    }

    const ok = await this.userCacheService.setImpersonation(
      userData.auth0Id,
      {
        target: { ...personDetails[0], impersonated: true } as any,
        startedAt: Date.now(),
      },
      IMPERSONATION_TTL_MS,
    );

    if (!ok) {
      throw new InternalServerErrorException('Failed to persist impersonation state');
    }

    return true;
  }

  async impersonationexit(userData: any) {
    try {
      await this.userCacheService.clearImpersonation(userData.auth0Id);
      // Drop any cached row under the admin's auth0Id, so the next request
      // loads the admin's own row and not the target's.
      await this.userCacheService.invalidateUser({ auth0Id: userData.auth0Id });

      // While impersonating, userData is the target's row. The person who
      // exits is the admin, found by the auth0Id the token really carries.
      const [admin] = await this.drizzle.db
        .select({ id: user.id, uid: user.uid, email: user.email })
        .from(user)
        .where(eq(user.auth0Id, userData.auth0Id))
        .limit(1);
      const actor = admin ?? { id: userData.id, uid: userData.uid, email: userData.email };

      this.auditService.log('user', {
        action: 'impersonation',
        entityId: userData.id,
        entityUid: userData.uid,
        userId: actor.id,
        newValues: {
          phase: 'exit',
          exitedBy: actor.email,
          ...(userData.impersonated === true ? { impersonatedEmail: userData.email } : {}),
        },
        source: 'web',
      });

      return true;
    } catch (error) {
      this.logger.error('impersonationexit failed', error as any);
      throw new InternalServerErrorException('Failed to exit impersonation');
    }
  }

  async getWorkspaceSettings(uid: string): Promise<WorkspaceSettings> {
    const result = await this.drizzle.db
      .select({ settings: workspace.settings })
      .from(workspace)
      .where(eq(workspace.uid, uid))
      .limit(1);

    if (result.length === 0) throw new NotFoundException('Workspace not found');

    return { ...DEFAULT_WORKSPACE_SETTINGS, ...result[0].settings } as WorkspaceSettings;
  }

  async updateWorkspaceSettings(uid: string, patch: WorkspaceSettingsPatch, userId?: number): Promise<WorkspaceSettings> {
    const current = await this.getWorkspaceSettings(uid);

    // withoutUndefined: a validated body carries every field of its class, and
    // the ones the client left out are undefined. Those must not erase values.
    const updated: WorkspaceSettings = {
      ...current,
      ...withoutUndefined(patch),
      notifications: {
        ...current.notifications,
        ...withoutUndefined(patch.notifications ?? {}),
      },
      approvalSettings: {
        sources: {
          ...current.approvalSettings.sources,
          ...withoutUndefined(patch.approvalSettings?.sources ?? {}),
        },
        siteApprovalRequired:
          patch.approvalSettings?.siteApprovalRequired ??
          current.approvalSettings.siteApprovalRequired,
      },
    };

    // The approval-board parts of the patch are not just defaults for future
    // projects: a workspace owner changing them expects the existing projects
    // in the workspace to pick up the change too. Only the values that really
    // differ from what the workspace had are written. A client may send the
    // whole settings object, and a value that did not change must not overwrite
    // what a project chose for itself.
    const projectApprovalPatch: Record<string, unknown> = {};
    if (updated.approvalBoardEnabled !== current.approvalBoardEnabled) {
      projectApprovalPatch.approvalBoardEnabled = updated.approvalBoardEnabled;
    }
    const changedApproval = diffApprovalSettings(current.approvalSettings, updated.approvalSettings);
    if (changedApproval) {
      const { sources, ...rest } = changedApproval;
      projectApprovalPatch.approvalSettings = sql`${project.approvalSettings} || ${JSON.stringify(rest)}::jsonb || jsonb_build_object('sources', coalesce(${project.approvalSettings}->'sources', '{}'::jsonb) || ${JSON.stringify(sources)}::jsonb)`;
    }

    const result = await this.drizzle.db.transaction(async (tx) => {
      const updatedWorkspace = await tx
        .update(workspace)
        .set({ settings: updated })
        .where(eq(workspace.uid, uid))
        .returning({ id: workspace.id, settings: workspace.settings });

      if (updatedWorkspace.length === 0) throw new NotFoundException('Workspace not found');

      if (Object.keys(projectApprovalPatch).length > 0) {
        await tx
          .update(project)
          .set(projectApprovalPatch)
          .where(and(
            eq(project.workspaceId, updatedWorkspace[0].id),
            // A personal project has no team to review it, and new ones never
            // take these settings either.
            eq(project.isPersonal, false),
            isNull(project.deletedAt),
          ));
      }

      return updatedWorkspace;
    });

    this.auditService.log('workspace', {
      action: 'update',
      entityId: result[0].id,
      userId,
      oldValues: current as any,
      newValues: updated as any,
      source: 'web',
    });

    return result[0].settings as WorkspaceSettings;
  }

  async updateProjectStatus(workspaceUid: string, projectUid: string, status: 'active' | 'in_review' | 'suspended' | 'disabled', userId?: number) {
    const ws = await this.drizzle.db
      .select({ id: workspace.id })
      .from(workspace)
      .where(eq(workspace.uid, workspaceUid))
      .limit(1);

    if (ws.length === 0) throw new NotFoundException('Workspace not found');

    const result = await this.drizzle.db
      .update(project)
      .set({ status })
      .where(and(eq(project.uid, projectUid), eq(project.workspaceId, ws[0].id), isNull(project.deletedAt)))
      .returning({ id: project.id, uid: project.uid, slug: project.slug, status: project.status });

    if (result.length === 0) throw new NotFoundException('Project not found in this workspace');

    // Suspending makes the project read-only; apply it now, not in a minute.
    await this.projectCacheService.invalidateProjectState(result[0].uid);
    // It also takes the Impact Page off the public web.
    await this.projectCacheService.invalidatePublicPage(result[0].uid, result[0].slug);

    this.auditService.log('project', {
      action: 'update',
      entityId: result[0].id,
      entityUid: result[0].uid,
      userId,
      workspaceId: ws[0].id,
      newValues: { status },
      source: 'web',
    });

    return result[0];
  }

  async getWorkspaceProjects(uid: string) {
    const ws = await this.drizzle.db
      .select({ id: workspace.id })
      .from(workspace)
      .where(eq(workspace.uid, uid))
      .limit(1);

    if (ws.length === 0) throw new NotFoundException('Workspace not found');

    const workspaceId = ws[0].id;

    const projects = await this.drizzle.db
      .select({
        id: project.id,
        uid: project.uid,
        name: project.name,
        slug: project.slug,
        description: project.description,
        purpose: project.purpose,
        type: project.type,
        ecosystem: project.ecosystem,
        country: project.country,
        isPublic: project.isPublic,
        isActive: project.isActive,
        isPrimary: project.isPrimary,
        isPersonal: project.isPersonal,
        website: project.website,
        image: project.image,
        target: project.target,
        approvalBoardEnabled: project.approvalBoardEnabled,
        flag: project.flag,
        status: project.status,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        ownerUid: user.uid,
        ownerDisplayName: user.displayName,
        ownerEmail: user.email,
        ownerImage: user.image,
        ownerSlug: user.slug,
      })
      .from(project)
      .leftJoin(user, eq(project.createdById, user.id))
      .where(and(eq(project.workspaceId, workspaceId), isNull(project.deletedAt)))
      .orderBy(desc(project.createdAt));

    if (projects.length === 0) return [];

    const projectIds = projects.map((p) => p.id);

    const memberCounts = await this.drizzle.db
      .select({
        projectId: projectMember.projectId,
        count: sql<number>`count(*)::int`,
      })
      .from(projectMember)
      .where(
        and(
          inArray(projectMember.projectId, projectIds),
          isNull(projectMember.deletedAt),
          eq(projectMember.status, 'active'),
        ),
      )
      .groupBy(projectMember.projectId);

    const sites = await this.drizzle.db
      .select({
        uid: site.uid,
        projectId: site.projectId,
        name: site.name,
        description: site.description,
        status: site.status,
        // Hectares from the polygon: the stored column is not one unit (the
        // mobile create writes a planar sum over degrees), and this list
        // labels the value "ha". safeAreaSqm, because one invalid site
        // polygon used to fail this whole list with a 500.
        area: sql<number | null>`CASE
          WHEN ${site.location} IS NOT NULL THEN round((${safeAreaSqm(site.location)} / 10000.0)::numeric, 2)::float8
          ELSE ${site.area}
        END`,
        soilType: site.soilType,
        elevation: site.elevation,
        waterAccess: site.waterAccess,
        accessibility: site.accessibility,
        expectedTreeCount: site.expectedTreeCount,
        image: site.image,
        reviewStatus: site.reviewStatus,
        plannedPlantingDate: site.plannedPlantingDate,
        actualPlantingDate: site.actualPlantingDate,
        flag: site.flag,
        createdAt: site.createdAt,
        updatedAt: site.updatedAt,
      })
      .from(site)
      .where(and(inArray(site.projectId, projectIds), isNull(site.deletedAt)))
      .orderBy(asc(site.createdAt));

    const memberCountMap = new Map(memberCounts.map((m) => [m.projectId, m.count]));
    const sitesMap = new Map<number, typeof sites>();
    for (const s of sites) {
      const existing = sitesMap.get(s.projectId) ?? [];
      existing.push(s);
      sitesMap.set(s.projectId, existing);
    }

    return projects.map(({ ownerUid, ownerDisplayName, ownerEmail, ownerImage, ownerSlug, ...p }) => ({
      ...p,
      owner: ownerUid ? { uid: ownerUid, displayName: ownerDisplayName, email: ownerEmail, image: ownerImage, slug: ownerSlug } : null,
      memberCount: memberCountMap.get(p.id) ?? 0,
      siteCount: (sitesMap.get(p.id) ?? []).length,
      sites: sitesMap.get(p.id) ?? [],
    }));
  }


  //   /**
  //    * Get all organizations that a user belongs to
  //    */
  //   async findAllByUser(userId: number): Promise<any[]> {
  //     const userOrganizations = await this.drizzle.db
  //       .select({
  //         uid: workspace.uid,
  //         name: workspace.name,
  //         slug: workspace.slug,
  //         description: workspace.description,
  //         logo: workspace.logo,
  //         primaryColor: workspace.primaryColor,
  //         secondaryColor: workspace.secondaryColor,
  //         email: workspace.email,
  //         phone: workspace.phone,
  //         website: workspace.website,
  //         address: workspace.address,
  //         country: workspace.country,
  //         timezone: workspace.timezone,
  //         isActive: workspace.isActive,
  //         createdAt: workspace.createdAt,
  //         updatedAt: workspace.updatedAt,
  //         deletedAt: workspace.deletedAt,
  //         // User's membership details
  //         userRole: workspaceMembers.role,
  //         userStatus: workspaceMembers.status,
  //         joinedAt: workspaceMembers.joinedAt,
  //       })
  //       .from(workspaceMembers)
  //       .innerJoin(workspace, eq(workspaceMembers.workspaceId, workspace.id))
  //       .where(and(
  //         eq(workspaceMembers.userId, userId),
  //         eq(workspace.type, 'private'),
  //       ))
  //       .orderBy(workspace.name);



  //     return userOrganizations;
  //   }

  //   /**
  //    * Get organization by ID with member and project counts
  //    */
  //   async findById(orgId: number): Promise<OrganizationResponseDto> {
  //     return this.getOrganizationWithCounts(orgId);
  //   }

  //   /**
  //    * Get organization by UID with member and project counts
  //    */
  //   async findByUid(orgUid: string): Promise<OrganizationResponseDto> {
  //     const org = await this.drizzle.db
  //       .select()
  //       .from(workspace)
  //       .where(eq(workspace.uid, orgUid))
  //       .limit(1);

  //     if (org.length === 0) {
  //       throw new NotFoundException('Organization not found');
  //     }

  //     return this.getOrganizationWithCounts(org[0].id);
  //   }

  //   /**
  //    * Generate unique slug from organization name
  //    */
  //   private async generateUniqueSlug(name: string): Promise<string> {
  //     // Convert name to slug format (lowercase, replace spaces with hyphens, remove special chars)
  //     let baseSlug = name
  //       .toLowerCase()
  //       .trim()
  //       .replace(/[^\w\s-]/g, '') // Remove special characters
  //       .replace(/\s+/g, '-') // Replace spaces with hyphens
  //       .replace(/--+/g, '-') // Replace multiple hyphens with single
  //       .replace(/^-|-$/g, ''); // Remove leading/trailing hyphens

  //     if (!baseSlug) {
  //       throw new BadRequestException('Organization name must contain valid characters for slug generation');
  //     }

  //     let slug = baseSlug;
  //     let counter = 1;

  //     // Keep trying until we find a unique slug
  //     while (true) {
  //       const existing = await this.drizzle.db
  //         .select()
  //         .from(workspace)
  //         .where(
  //           and(
  //             eq(workspace.slug, slug),
  //             isNull(workspace.deletedAt)
  //           )
  //         )
  //         .limit(1);

  //       if (existing.length === 0) {
  //         return slug;
  //       }

  //       // If slug exists, append counter
  //       slug = `${baseSlug}-${counter}`;
  //       counter++;

  //       // Prevent infinite loop
  //       if (counter > 1000) {
  //         throw new ConflictException('Unable to generate unique slug for organization');
  //       }
  //     }
  //   }

  //   /**
  //    * Get organization with member and project counts
  //    */
  //   private async getOrganizationWithCounts(orgId: number): Promise<any> {
  //     const [org] = await this.drizzle.db
  //       .select()
  //       .from(workspace)
  //       .where(eq(workspace.id, orgId))
  //       .limit(1);

  //     if (!org) {
  //       throw new NotFoundException('Organization not found');
  //     }

  //     const counts = await this.getOrganizationCounts(orgId);

  //     return {
  //       ...org,
  //       ...counts,
  //     };
  //   }

  //   /**
  //    * Get member and project counts for an organization
  //    */
  //   private async getOrganizationCounts(orgId: number): Promise<{ memberCount: number; projectCount: number }> {
  //     // Get member count
  //     const [memberCountResult] = await this.drizzle.db
  //       .select({ count: count() })
  //       .from(workspaceMembers)
  //       .where(eq(workspaceMembers.workspaceId, orgId));

  //     // Get project count (including soft-deleted projects in count as per your requirement)
  //     const [projectCountResult] = await this.drizzle.db
  //       .select({ count: count() })
  //       .from(projects)
  //       .where(eq(projects.workspaceId, orgId));

  //     return {
  //       memberCount: memberCountResult.count || 0,
  //       projectCount: projectCountResult.count || 0,
  //     };
  //   }

  async getAllWorkspaces() {
    return await this.drizzle.db
      .select({
        uid: workspace.uid,
        name: workspace.name,
        slug: workspace.slug,
        type: workspace.type,
      })
      .from(workspace)
      .where(isNull(workspace.deletedAt))
      .orderBy(asc(workspace.name));
  }

  async transferProject(workspaceUid: string, projectUid: string, targetWorkspaceUid: string, userId: number) {
    if (workspaceUid === targetWorkspaceUid) {
      throw new BadRequestException('Project is already in this workspace');
    }

    const [sourceWs] = await this.drizzle.db
      .select({ id: workspace.id })
      .from(workspace)
      .where(eq(workspace.uid, workspaceUid))
      .limit(1);
    if (!sourceWs) throw new NotFoundException('Source workspace not found');

    const [targetWs] = await this.drizzle.db
      .select({ id: workspace.id })
      .from(workspace)
      .where(eq(workspace.uid, targetWorkspaceUid))
      .limit(1);
    if (!targetWs) throw new NotFoundException('Target workspace not found');

    const [targetMembership] = await this.drizzle.db
      .select({ role: workspaceMember.role })
      .from(workspaceMember)
      .where(
        and(
          eq(workspaceMember.workspaceId, targetWs.id),
          eq(workspaceMember.userId, userId),
          inArray(workspaceMember.role, ['owner', 'admin']),
          eq(workspaceMember.status, 'active'),
        ),
      )
      .limit(1);
    if (!targetMembership) {
      throw new ForbiddenException('Workspace admin access required on destination workspace');
    }

    const result = await this.drizzle.db
      .update(project)
      .set({ workspaceId: targetWs.id })
      .where(and(eq(project.uid, projectUid), eq(project.workspaceId, sourceWs.id), isNull(project.deletedAt)))
      .returning({ id: project.id, uid: project.uid, slug: project.slug });

    if (result.length === 0) throw new NotFoundException('Project not found in source workspace');

    // The Impact Page carries the name and logo of the workspace.
    await this.projectCacheService.invalidatePublicPage(result[0].uid, result[0].slug);

    this.auditService.log('project', {
      action: 'update',
      entityId: result[0].id,
      entityUid: result[0].uid,
      userId,
      workspaceId: targetWs.id,
      oldValues: { workspaceId: sourceWs.id },
      newValues: { workspaceId: targetWs.id },
      source: 'web',
    });

    return { success: true, projectUid, targetWorkspaceUid };
  }
}