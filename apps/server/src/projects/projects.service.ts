// src/projects/projects.service.ts
import { Injectable, NotFoundException, ForbiddenException, ConflictException, BadRequestException, UnauthorizedException, InternalServerErrorException, HttpException } from '@nestjs/common';
import { DrizzleService } from '../database/drizzle.service';
import { project, projectMember, user, workspace, workspaceMember, projectInvites, bulkInvite, image, DEFAULT_PROJECT_APPROVAL_SETTINGS, ProjectApprovalSettings } from '../database/schema';
import { CreateProjectDto } from './dto/create-project.dto';
import { ProjectMembership, ServiceResponse, UpdateProjectDto } from './dto/update-project.dto';
import { PatchProjectDto } from './dto/patch-project.dto';
import { AddProjectMemberDto } from './dto/add-project-member.dto';
import { UpdateProjectRoleDto } from './dto/update-project-role.dto';
import { UpdateExtraPermissionsDto } from './dto/update-extra-permissions.dto';
import { eq, and, or, desc, ne, asc, gt, isNull, inArray, lte } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import { EmailService } from '../email/email.service';
import { publicPageCacheKeys } from '../public-page/public-page.types';
import { v4 as uuidv4 } from 'uuid';
import { generateUid } from 'src/util/uidGenerator';
import { User } from 'src/users/entities/user.entity';
import { NotificationType } from 'src/notification/dto/notification.dto';
import { NotificationService } from 'src/notification/notification.service';
import { isValidEmailDomain } from 'src/util/domainValidationHelper';
import { CACHE_KEYS, CACHE_TTL } from 'src/cache/cache-keys';
import { CacheService } from 'src/cache/cache.service';
import { ProjectCacheService } from 'src/cache/project-cache.service';
import { UserCacheService } from 'src/cache/user-cache.service';
import { AuditService, AuditLogQueryDto } from 'src/audit/audit.service';
import { effectiveExtraPermissions } from './extra-permissions.util';
import { isPlatformWorkspace } from './platform-project.util';

// `viaWorkspaceAdmin` marks a membership the guard synthesized from a workspace
// owner/admin role rather than read from `project_member`. Routes that are happy
// with the usual "workspace admins can act on any project in their workspace"
// rule can ignore it; a route that needs a real membership of the project itself
// (TreeMatch, which writes irreversible claims to TTC) reads it and refuses.
/** Longest an open invite link may stay valid. */
const INVITE_LINK_MAX_DAYS = 90;

export interface ProjectGuardResponse { projectId: number, role: string, userId: number, projectName: string, siteAccess: string, restrictedSites: string[] | null, extraPermissions: string[] | null, viaWorkspaceAdmin?: boolean }

export interface ProjectMemberResponse {
  role: string;
  joinedAt: Date | null;
  invitedAt: Date | null;
  lastActiveAt: Date | null;
  user: {
    uid: string;
    name: string | null;
    email: string;
    image: string | null;
    isActive: boolean;
  };
}

export interface ProjectInviteResponse {
  email: string;
  role: string;
  status: string;
  message: string | null;
  expiresAt: Date;
  acceptedAt: Date | null;
  createdAt: Date;
  token: string;
  invitedBy: {
    uid: string;
    name: string | null;
    email: string;
  };
}

export interface ProjectInviteStatusResponse {
  uid: string;
  email: string;
  role: string;
  message: string | null;
  status: string;
  expiresAt: Date;
  createdAt: Date;
  isExpired: boolean;
  project: {
    uid: string;
    name: string;
    description: string | null;
    slug: string;
    country: string | null;
    image: string | null;
  };
  invitedBy: {
    uid: string;
    name: string | null;
    email: string;
    displayName: string | null;
    image: string | null;
  };
}

export interface ProjectMembersAndInvitesResponse {
  members: ProjectMemberResponse[];
  invitations: ProjectInviteResponse[];
}

const MAX_INVITE_EMAILS_PER_ADDRESS_PER_DAY = 10;

@Injectable()
export class ProjectsService {
  constructor(
    private drizzleService: DrizzleService,
    private emailService: EmailService,
    private notificationService: NotificationService,
    private projectCacheService: ProjectCacheService,
    private userCacheService: UserCacheService,
    private auditLogsService: AuditService,
    private cacheService: CacheService
  ) { }

  /**
   * Drops the cached public page for a project. The page's hero cover falls
   * back to the project image gallery, so adding or removing a gallery image
   * changes what the public page shows and must not wait out the cache TTL.
   */
  private async dropPublicPageCache(projectId: number): Promise<void> {
    const rows = await this.drizzleService.db
      .select({ uid: project.uid, slug: project.slug })
      .from(project)
      .where(eq(project.id, projectId))
      .limit(1);
    if (!rows.length) return;

    for (const key of publicPageCacheKeys(rows[0].uid, rows[0].slug)) {
      await this.cacheService.delete(key);
    }
  }


  private getGeoJSONForPostGIS(locationInput: any): any {
    if (!locationInput) {
      return null;
    }

    // If it's a Feature, extract the geometry
    if (locationInput.type === 'Feature' && locationInput.geometry) {
      return locationInput.geometry;
    }

    // If it's a FeatureCollection, extract the first geometry
    if (locationInput.type === 'FeatureCollection' &&
      locationInput.features &&
      locationInput.features.length > 0 &&
      locationInput.features[0].geometry) {
      return locationInput.features[0].geometry;
    }


    // If it's already a geometry object, use it directly
    if (['Point', 'LineString', 'Polygon', 'MultiPoint', 'MultiLineString', 'MultiPolygon', 'GeometryCollection'].includes(locationInput.type)) {
      return locationInput;
    }
    throw new BadRequestException('Invalid GeoJSON format');
  }




  private generateSlug(projectName: string): string {
    return projectName
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '') // Remove special chars
      .replace(/\s+/g, '-')         // Replace spaces with hyphens
      .replace(/-+/g, '-')          // Replace multiple hyphens with single
      .trim()
      .substring(0, 255); // Ensure it fits in varchar(255)
  }


  async createPersonalProject(userData: User): Promise<any> {
    if (!userData.primaryWorkspaceUid) {
      throw new BadRequestException({ message: 'No workspace set', code: 'no_primary_workspace' });
    }
    const workspaceId = await this.projectCacheService.getWorkspaceId(userData.primaryWorkspaceUid)
    if (!workspaceId) {
      throw new NotFoundException({ message: 'Workspace not found', code: 'workspace_not_found' });
    }
    try {
      const existingProject = await this.drizzleService.db
        .select({ id: project.id })
        .from(project)
        .where(
          and(
            eq(project.isPersonal, true),
            eq(project.createdById, userData.id),
            eq(project.workspaceId, workspaceId)
          )
        )
        .limit(1);

      if (existingProject.length > 0) {
        await this.userCacheService.invalidateUser(userData)
        return {
          message: 'Personal project already exists in this workspace',
          statusCode: 201,
          error: 'personal_project_exists',
          data: null,
          code: 'personal_project_exists',
        };
      }

      const result = await this.drizzleService.db.transaction(async (tx) => {
        const [projectData] = await tx
          .insert(project)
          .values({
            uid: generateUid('proj'),
            createdById: userData.id,
            workspaceId: workspaceId,
            slug: `${this.generateSlug(userData.displayName)}-${Date.now()}`,
            name: `${userData.displayName}'s personal project`,
            isPersonal: true,
          })
          .returning();

        await tx
          .insert(projectMember)
          .values({
            uid: generateUid('projmem'),
            projectId: projectData.id,
            userId: userData.id,
            projectRole: 'owner',
            joinedAt: new Date(),
          });
        await tx.update(user)
          .set({ primaryWorkspaceUid: userData.primaryWorkspaceUid, primaryProjectUid: projectData.uid })
          .where(eq(user.id, userData.id));

        return projectData;
      });

      // Only touch the cache and send side effects once the rows are committed,
      // so a rollback can never leave a cached user pointing at a project that
      // does not exist.
      await this.userCacheService.refreshAuthUser({ ...userData, primaryWorkspaceUid: userData.primaryWorkspaceUid, primaryProjectUid: result.uid });
      this.notificationService.createNotification({
        userId: userData.id,
        type: NotificationType.MEMBER,
        title: 'New Project Created',
        message: `Your project ${result.name} has been created successfully.`
      }).catch(err => console.error('Notification failed:', err));

      this.auditLogsService.log('project', {
        action: 'create',
        entityId: result.id,
        entityUid: result.uid,
        userId: userData.id,
        projectId: result.id,
        newValues: { name: result.name, type: 'personal', workspaceId },
        source: 'web',
      });

      return {
        message: 'Personal project created successfully',
        statusCode: 201,
        error: null,
        data: result,
        code: 'personal_project_created',
      };

    } catch (error) {
      console.error('Error creating personal project:', error);
      return {
        message: 'Failed to create personal project',
        statusCode: 500,
        error: error.message || 'internal_server_error',
        data: null,
        code: 'personal_project_creation_failed',
      };
    }
  }


  async createMigrationProject(userData: User): Promise<any> {
    const workspaceSlug = userData.type === 'tpo' ? 'platform-projects' : 'private-projects';
    const [workspaceData] = await this.drizzleService.db
      .select({ id: workspace.id })
      .from(workspace)
      .where(eq(workspace.slug, workspaceSlug))
      .limit(1);
    if (!workspaceData) {
      return {
        message: `Workspace '${workspaceSlug}' not found`,
        statusCode: 500,
        error: 'workspace_not_found',
        data: null,
        code: 'personal_project_creation_failed',
      };
    }
    try {
      const result = await this.drizzleService.db.transaction(async (tx) => {
        const [projectData] = await tx
          .insert(project)
          .values({
            uid: generateUid('proj'),
            createdById: userData.id,
            workspaceId: workspaceData.id,
            slug: `${this.generateSlug(userData.displayName)}-${Date.now()}`,
            name: `${userData.displayName}'s personal project`,
            isPersonal: true,
          })
          .returning();

        await tx
          .insert(projectMember)
          .values({
            uid: generateUid('projmem'),
            projectId: projectData.id,
            userId: userData.id,
            projectRole: 'owner',
            joinedAt: new Date(),
          });

        await tx
          .insert(workspaceMember)
          .values({
            uid: generateUid('workmem'),
            workspaceId: workspaceData.id,
            userId: userData.id,
            role: 'member',
            status: 'active',
            joinedAt: new Date(),
          })
          .onConflictDoNothing();

        await tx.update(user)
          .set({ primaryWorkspaceUid: userData.primaryWorkspaceUid, primaryProjectUid: projectData.uid })
          .where(eq(user.id, userData.id)),
          await this.userCacheService.refreshAuthUser({ ...userData, primaryWorkspaceUid: userData.primaryWorkspaceUid, primaryProjectUid: projectData.uid })
        this.notificationService.createNotification({
          userId: userData.id,
          type: NotificationType.MEMBER,
          title: 'New Project Created',
          message: `Your personal project has been created successfully.`
        }).catch(err => console.error('Notification failed:', err));
        return project;
      });
      return {
        message: 'Personal project created successfully',
        statusCode: 201,
        error: null,
        data: result,
        code: 'personal_project_created',
      };

    } catch (error) {
      console.error('Error creating personal project:', error);
      return {
        message: 'Failed to create personal project',
        statusCode: 500,
        error: error.message || 'internal_server_error',
        data: null,
        code: 'personal_project_creation_failed',
      };
    }
  }


  /** See ProjectsController.getProjectAccess. Same fields as a list entry. */
  async getProjectAccessSummary(membership: ProjectGuardResponse) {
    const [row] = await this.drizzleService.db
      .select({
        project: {
          uid: project.uid,
          slug: project.slug,
          name: project.name,
          type: project.type,
          target: project.target,
          description: project.description,
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
          location: project.originalGeometry,
        },
        workspace: {
          uid: workspace.uid,
          name: workspace.name,
          slug: workspace.slug,
          type: workspace.type,
        },
      })
      .from(project)
      .innerJoin(workspace, eq(project.workspaceId, workspace.id))
      .where(and(eq(project.id, membership.projectId), isNull(project.deletedAt)))
      .limit(1);
    if (!row) throw new NotFoundException('Project not found');
    return {
      message: 'Project access fetched successfully',
      statusCode: 200,
      error: null,
      data: {
        ...row.project,
        workspace: row.workspace,
        isPlatform: isPlatformWorkspace(row.workspace),
        userRole: membership.role,
        extraPermissions: effectiveExtraPermissions(membership.role, membership.extraPermissions),
        viaWorkspaceAdmin: membership.viaWorkspaceAdmin === true,
      },
      code: 'project_access_fetched',
    };
  }

  async findProjectsAndWorkspace(userData: User) {
    try {
      const projectsResult = await this.drizzleService.db
        .select({
          project: {
            uid: project.uid,
            slug: project.slug,
            name: project.name,
            type: project.type,
            target: project.target,
            description: project.description,
            createdAt: project.createdAt,
            updatedAt: project.updatedAt,
            location: project.originalGeometry,
            deletedAt: project.deletedAt
          },
          projectRole: projectMember.projectRole,
          extraPermissions: projectMember.extraPermissions,
          workspace: {
            uid: workspace.uid,
            name: workspace.name,
            slug: workspace.slug,
            type: workspace.type
          }
        })
        .from(projectMember)
        .innerJoin(project, eq(projectMember.projectId, project.id))
        .innerJoin(workspace, eq(project.workspaceId, workspace.id))
        .where(
          and(
            eq(projectMember.userId, userData.id),
            // Removal only soft deletes the membership, so without this the
            // project stays in the user's own list after they are removed.
            isNull(projectMember.deletedAt)
          )
        );

      const workspacesResult = await this.drizzleService.db
        .select({
          workspace: {
            uid: workspace.uid,
            name: workspace.name,
            slug: workspace.slug,
            type: workspace.type,
            description: workspace.description,
            isActive: workspace.isActive,
            createdAt: workspace.createdAt
          },
          workspaceRole: workspaceMember.role,
          memberStatus: workspaceMember.status
        })
        .from(workspaceMember)
        .innerJoin(workspace, eq(workspaceMember.workspaceId, workspace.id))
        .where(eq(workspaceMember.userId, userData.id));

      return {
        message: 'User projects and workspaces fetched successfully',
        statusCode: 200,
        error: null,
        data: {
          projects: projectsResult.filter(el => el.project.deletedAt === null).map(({ project, projectRole, extraPermissions, workspace }) => ({
            ...project,
            isPlatform: isPlatformWorkspace(workspace),
            userRole: projectRole,
            // What the member may do beyond the role, so the web can show it.
            extraPermissions: effectiveExtraPermissions(projectRole, extraPermissions),
            workspace: workspace
          })),
          workspaces: workspacesResult.map(({ workspace, workspaceRole, memberStatus }) => ({
            ...workspace,
            userRole: workspaceRole,
            memberStatus: memberStatus
          }))
        },
        code: 'user_projects_workspaces_fetched',
      };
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

  async getMemberRoleFromUid(projectUid: string, userId: number): Promise<ProjectGuardResponse | null> {
    try {
      const projectData = await this.drizzleService.db
        .select()
        .from(project)
        .where(and(eq(project.uid, projectUid), isNull(project.deletedAt)))
        .then(results => {
          if (results.length === 0) throw new NotFoundException('Project not found');
          return results[0];
        });

      if (!projectData) {
        throw new NotFoundException('Project not found');
      }

      const membershipQuery = await this.drizzleService.db
        .select({ role: projectMember.projectRole, userId: projectMember.userId, siteAccess: projectMember.siteAccess, restrictedSites: projectMember.restrictedSites, extraPermissions: projectMember.extraPermissions })
        .from(projectMember)
        .where(
          and(
            eq(projectMember.projectId, projectData.id),
            eq(projectMember.userId, userId),
            // Without this a removed member keeps every project permission,
            // because the row is still there with deleted_at set.
            isNull(projectMember.deletedAt)
          )
        )
        .limit(1);
      const payload = membershipQuery.length > 0 ? { projectName: projectData.name, projectId: projectData.id, role: membershipQuery[0].role, userId: membershipQuery[0].userId, siteAccess: membershipQuery[0].siteAccess, restrictedSites: membershipQuery[0].restrictedSites, extraPermissions: effectiveExtraPermissions(membershipQuery[0].role, membershipQuery[0].extraPermissions) } : null
      if (payload) {
        await this.projectCacheService.setUserProject(projectData.uid, userId, payload)
      }
      return payload
    } catch (error) {
      if (error instanceof NotFoundException) {
        return null;
      }
      console.error('getMemberRoleFromUid failed', { projectUid, userId, error });
      throw error;
    }
  }

  /**
   * Deleted flag and status for the guard. Cached for a minute; delete and
   * status changes drop the entry so they apply at once on this dyno.
   */
  async getProjectAccessState(projectUid: string): Promise<{ deleted: boolean; status: string } | null> {
    const cached = await this.projectCacheService.getProjectState(projectUid);
    if (cached) {
      return cached.missing ? null : { deleted: !!cached.deleted, status: cached.status ?? 'active' };
    }
    const [row] = await this.drizzleService.db
      .select({ deletedAt: project.deletedAt, status: project.status })
      .from(project)
      .where(eq(project.uid, projectUid))
      .limit(1);
    const state = row ? { deleted: row.deletedAt !== null, status: row.status } : null;
    await this.projectCacheService.setProjectState(projectUid, state);
    return state;
  }

  async getWorkspaceAdminRoleForProject(projectUid: string, userId: number): Promise<{ projectId: number } | null> {
    try {
      const [proj] = await this.drizzleService.db
        .select({ id: project.id, workspaceId: project.workspaceId })
        .from(project)
        .where(and(eq(project.uid, projectUid), isNull(project.deletedAt)))
        .limit(1);
      if (!proj) return null;

      // A deleted workspace grants nothing: its former admins must not keep
      // admin rights over the projects that were left inside it.
      const [member] = await this.drizzleService.db
        .select({ role: workspaceMember.role })
        .from(workspaceMember)
        .innerJoin(workspace, and(eq(workspace.id, workspaceMember.workspaceId), isNull(workspace.deletedAt)))
        .where(
          and(
            eq(workspaceMember.workspaceId, proj.workspaceId),
            eq(workspaceMember.userId, userId),
            inArray(workspaceMember.role, ['owner', 'admin']),
            eq(workspaceMember.status, 'active'),
          ),
        )
        .limit(1);
      return member ? { projectId: proj.id } : null;
    } catch {
      return null;
    }
  }

  /**
   * Whether a project belongs to the Plant-for-the-Planet platform workspace.
   * Platform projects have stricter approval rules: only a superadmin may
   * approve interventions/sites or grant approval permissions.
   */
  async isPlatformProject(projectId: number): Promise<boolean> {
    try {
      const [row] = await this.drizzleService.db
        .select({ slug: workspace.slug, type: workspace.type })
        .from(project)
        .innerJoin(workspace, eq(project.workspaceId, workspace.id))
        .where(eq(project.id, projectId))
        .limit(1);
      return isPlatformWorkspace(row);
    } catch {
      return false;
    }
  }

  /**
   * Whether the user is the owner of the workspace that owns the project.
   * On platform projects, only the workspace owner may approve/reject/review,
   * so this is the authority check used by the approval guard.
   */
  /**
   * Platform projects are read-only for their own owners and admins, except
   * while the project is in review. Only a superadmin (not impersonating) or
   * the platform workspace owner may change them at any time. The settings
   * page has enforced this in the UI; this is the server half, so the API
   * cannot be used to skip it (approval board included).
   */
  async assertCanChangePlatformSettings(
    projectId: number,
    membership: ProjectGuardResponse,
    requestUser: any,
  ): Promise<void> {
    if (!(await this.isPlatformProject(projectId))) return;
    if (requestUser?.type === 'superadmin' && requestUser?.impersonated !== true) return;
    if (await this.isWorkspaceOwnerForProject(projectId, membership.userId)) return;

    const [row] = await this.drizzleService.db
      .select({ status: project.status })
      .from(project)
      .where(eq(project.id, projectId))
      .limit(1);
    const isProjectManager = membership.role === 'owner' || membership.role === 'admin';
    if (isProjectManager && row?.status === 'in_review' && !membership.viaWorkspaceAdmin) return;

    throw new ForbiddenException({
      message: 'This platform project is read-only. Only the platform workspace owner can change it.',
      code: 'platform_project_read_only',
    });
  }

  async isWorkspaceOwnerForProject(projectId: number, userId: number): Promise<boolean> {
    try {
      const [member] = await this.drizzleService.db
        .select({ role: workspaceMember.role })
        .from(project)
        .innerJoin(
          workspaceMember,
          and(
            eq(workspaceMember.workspaceId, project.workspaceId),
            eq(workspaceMember.userId, userId),
            eq(workspaceMember.role, 'owner'),
            eq(workspaceMember.status, 'active'),
          ),
        )
        .where(eq(project.id, projectId))
        .limit(1);
      return !!member;
    } catch {
      return false;
    }
  }

  async createProject(createProjectDto: CreateProjectDto, userData: User): Promise<any> {
    try {
      // Prefer the workspace explicitly chosen on the client; fall back to the
      // user's primary workspace for legacy callers that don't send one.
      const targetWorkspaceUid = createProjectDto.workspaceUid ?? userData.primaryWorkspaceUid;
      if (!targetWorkspaceUid) {
        throw new ForbiddenException('User does not have a primary workspace set');
      }
      const workspaceId = await this.projectCacheService.getWorkspaceId(targetWorkspaceUid);
      if (!workspaceId) {
        throw new NotFoundException('Workspace not found');
      }

      // A user can only create projects in a workspace they actively belong to.
      // Non-members are refused: auto-joining them let anyone who knew a
      // workspace uid become a member of it and read its members and projects.
      // A superadmin (not while impersonating) may still create anywhere and is
      // added as a member below, in the same transaction as the project insert.
      const [membership] = await this.drizzleService.db
        .select({ role: workspaceMember.role })
        .from(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, workspaceId),
            eq(workspaceMember.userId, userData.id),
            eq(workspaceMember.status, 'active'),
          ),
        )
        .limit(1);
      const needsWorkspaceMembership = !membership;
      const isRealSuperAdmin =
        (userData as any)?.impersonated !== true && (userData as any)?.type === 'superadmin';
      if (needsWorkspaceMembership && !isRealSuperAdmin) {
        return {
          message: 'You are not a member of this workspace',
          statusCode: 403,
          error: 'forbidden',
          data: null,
          code: 'workspace_membership_required',
        };
      }

      const [workspaceData] = await this.drizzleService.db
        .select({ settings: workspace.settings })
        .from(workspace)
        .where(eq(workspace.id, workspaceId))
        .limit(1);
      const workspaceSettings = workspaceData?.settings;

      const projectStatus = workspaceSettings?.requireApprovalForNewProjects ? 'in_review' : 'active';
      const approvalBoardEnabled = workspaceSettings?.approvalBoardEnabled ?? false;
      const approvalSettings = workspaceSettings?.approvalSettings ?? DEFAULT_PROJECT_APPROVAL_SETTINGS;

      let locationValue: any = null;
      if (createProjectDto.location) {
        try {
          const geometry = this.getGeoJSONForPostGIS(createProjectDto.location);
          locationValue = sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geometry)}), 4326)`;
        } catch (error) {
          return {
            message: 'Invalid GeoJSON provided',
            statusCode: 400,
            error: 'invalid_geojson',
            data: null,
            code: 'invalid_project_geojson',
          };
        }
      }

      const result = await this.drizzleService.db.transaction(async (tx) => {
        const [projectData] = await tx
          .insert(project)
          .values({
            uid: generateUid('proj'),
            createdById: userData.id,
            workspaceId: workspaceId,
            slug: `${this.generateSlug(createProjectDto.projectName)}-${Date.now()}`,
            name: createProjectDto.projectName ?? '',
            type: createProjectDto.projectType ?? 'private',
            website: createProjectDto.projectWebsite ?? null,
            description: createProjectDto.description ?? null,
            target: createProjectDto.target ? Number(createProjectDto.target) : null,
            location: locationValue,
            originalGeometry: createProjectDto.location,
            status: projectStatus,
            approvalBoardEnabled: approvalBoardEnabled,
            approvalSettings: approvalSettings,
            isPersonal: false,
          })
          .returning();

        await tx
          .insert(projectMember)
          .values({
            uid: generateUid('projmem'),
            projectId: projectData.id,
            userId: userData.id,
            projectRole: 'owner',
            joinedAt: new Date(),
          });

        // Ensure the creator belongs to the target workspace. Mirrors the
        // workspaceMember shape used elsewhere in this service.
        if (needsWorkspaceMembership) {
          await tx
            .insert(workspaceMember)
            .values({
              uid: generateUid('workmem'),
              workspaceId: workspaceId,
              userId: userData.id,
              role: 'member',
              status: 'active',
              joinedAt: new Date(),
            })
            .onConflictDoNothing();
        }

        this.notificationService.createNotification({
          userId: userData.id,
          type: NotificationType.MEMBER,
          title: 'New Project Created',
          message: `Your project ${createProjectDto.projectName} has been created successfully.`,
        }).catch(err => console.error('Notification failed:', err));

        this.auditLogsService.log('project', {
          action: 'create',
          entityId: projectData.id,
          entityUid: projectData.uid,
          userId: userData.id,
          projectId: projectData.id,
          newValues: {
            name: createProjectDto.projectName,
            type: createProjectDto.projectType,
            description: createProjectDto.description,
            target: createProjectDto.target,
            workspaceId,
          },
          source: 'web',
        });

        return projectData;
      });

      return {
        message: 'Project created successfully',
        statusCode: 201,
        error: null,
        data: result,
        code: 'project_created',
      };
    } catch (error) {
      console.error('Error creating project:', error);
      return {
        message: 'Failed to create project',
        statusCode: 500,
        error: error.message || 'internal_server_error',
        data: null,
        code: 'project_creation_failed',
      };
    }
  }

  async inviteMember(address: string, role: string, membership: ProjectGuardResponse, currentUser: User): Promise<any> {
    // Accounts and invites are matched without regard to capitals.
    const email = address.trim().toLowerCase();
    const refuse = (statusCode: number, code: string, text: string) => ({
      message: text,
      statusCode,
      error: statusCode === 409 ? 'conflict' : code,
      data: null,
      code,
    });
    try {
      const expiryDate = new Date();
      expiryDate.setDate(expiryDate.getDate() + 7);

      const { refused, invitation } = await this.drizzleService.db.transaction(async (tx) => {
        // One at a time per address, so a double click does not send two emails.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`project-invite:${email}`}))`);

        const [existingMembership] = await tx
          .select({ id: projectMember.id })
          .from(projectMember)
          .innerJoin(user, eq(user.id, projectMember.userId))
          .where(
            and(
              eq(projectMember.projectId, membership.projectId),
              eq(sql`lower(${user.email})`, email),
              // A removed member is no longer a member, so they can be invited
              // back; their old row is revived when they accept.
              isNull(projectMember.deletedAt)
            )
          )
          .limit(1);
        if (existingMembership) {
          return { refused: refuse(409, 'user_already_member', 'User is already a member of this project') };
        }

        // An invite ran out but stayed "pending", which blocked every new one
        // to the same person.
        const now = new Date();
        const samePerson = and(
          eq(projectInvites.projectId, membership.projectId),
          eq(sql`lower(${projectInvites.email})`, email),
          eq(projectInvites.status, 'pending'),
        );
        await tx
          .update(projectInvites)
          .set({ status: 'expired', updatedAt: now })
          .where(and(samePerson, lte(projectInvites.expiresAt, sql`now()`)));
        const [existingInvite] = await tx
          .select({ id: projectInvites.id })
          .from(projectInvites)
          .where(samePerson)
          .limit(1);
        if (existingInvite) {
          return { refused: refuse(409, 'invite_already_sent', 'An invite has already been sent to this email') };
        }

        // Counts every project and sender: the limit protects the person who
        // gets the emails, also from someone who cancels and invites again.
        const [{ sent }] = await tx
          .select({ sent: sql<number>`count(*)::int` })
          .from(projectInvites)
          .where(
            and(
              eq(sql`lower(${projectInvites.email})`, email),
              gt(projectInvites.sentAt, new Date(now.getTime() - 24 * 60 * 60 * 1000)),
            ),
          );
        if (sent >= MAX_INVITE_EMAILS_PER_ADDRESS_PER_DAY) {
          return {
            refused: refuse(
              429,
              'invite_limit_reached',
              'This person got many invites today. Please try again tomorrow.',
            ),
          };
        }

        const [row] = await tx
          .insert(projectInvites)
          .values({
            projectId: membership.projectId,
            uid: generateUid('invi'),
            email,
            projectRole: role as 'owner' | 'admin' | 'contributor' | 'observer',
            invitedById: membership.userId,
            expiresAt: expiryDate,
            token: uuidv4(),
            sentAt: now,
          })
          .returning();
        return { invitation: row };
      });
      if (!invitation) return refused;

      const emailed = await this.emailService.sendProjectInviteEmail({
        email,
        projectName: membership.projectName,
        role,
        inviterName: currentUser.displayName || '',
        token: invitation.token,
        expiresAt: expiryDate,
      });
      if (!emailed) {
        // It used to say "sent" here, and the invite then blocked a second try.
        await this.drizzleService.db
          .update(projectInvites)
          .set({
            status: 'discarded',
            discardedAt: new Date(),
            discardedById: membership.userId,
            sentAt: null,
            updatedAt: new Date(),
          })
          .where(eq(projectInvites.id, invitation.id));
        return refuse(502, 'invite_email_failed', 'The invite email could not be sent. Please try again later.');
      }
      this.notificationService.createNotification(
        {
          userId: membership.userId,
          type: NotificationType.INVITE,
          title: 'Invite Sent',
          message: `Project Invites sent to ${email}.`

        })
      this.auditLogsService.log('project_invite', {
        action: 'invite',
        entityId: invitation.id,
        entityUid: invitation.token,
        userId: membership.userId,
        projectId: membership.projectId,
        newValues: {
          email,
          role,
          projectName: membership.projectName,
        },
        source: 'web',
      });
      return {
        message: 'Invitation sent successfully',
        statusCode: 201,
        error: null,
        data: invitation,
        code: 'invitation_sent',
      };
    } catch (error) {
      console.error('Error sending invitation:', error);
      return {
        message: 'Failed to send invitation',
        statusCode: 500,
        error: error.message || "internal_server_error",
        data: null,
        code: 'invitation_send_failed',
      };
    }
  }

  async getProjectMembersAndInvitations(membership: ProjectGuardResponse): Promise<ProjectMembersAndInvitesResponse> {
    const members = await this.drizzleService.db
      .select({
        role: projectMember.projectRole,
        joinedAt: projectMember.joinedAt,
        invitedAt: projectMember.invitedAt,
        lastActiveAt: projectMember.lastActiveAt,
        extraPermissions: projectMember.extraPermissions,
        siteAccess: projectMember.siteAccess,
        restrictedSites: projectMember.restrictedSites,
        joinSource: projectMember.joinSource,
        user: {
          name: user.displayName,
          email: user.email,
          image: user.image,
          isActive: user.isActive,
          uid: user.uid,
        }
      })
      .from(projectMember)
      .innerJoin(user, eq(user.id, projectMember.userId))
      .where(
        and(
          eq(projectMember.projectId, membership.projectId),
          isNull(projectMember.deletedAt)
        )
      )
      .orderBy(desc(projectMember.joinedAt));

    const invitations = await this.drizzleService.db
      .select({
        uid: projectInvites.uid,
        email: projectInvites.email,
        role: projectInvites.projectRole,
        status: projectInvites.status,
        message: projectInvites.message,
        expiresAt: projectInvites.expiresAt,
        acceptedAt: projectInvites.acceptedAt,
        createdAt: projectInvites.createdAt,
        token: projectInvites.token,
        invitedBy: {
          uid: user.uid,
          email: user.email,
          name: user.displayName,
        }
      })
      .from(projectInvites)
      .innerJoin(user, eq(projectInvites.invitedById, user.id))
      .where(
        and(
          eq(projectInvites.projectId, membership.projectId),
          eq(projectInvites.status, 'pending')
        )
      )
      .orderBy(desc(projectInvites.createdAt));

    return {
      members,
      invitations
    };
  }

  async getProjectTeamActivity(membership: ProjectGuardResponse, query: { page?: number; limit?: number } = {}) {
    return this.auditLogsService.getProjectTeamActivity(membership.projectId, query);
  }

  async getProjectActivityLogs(membership: ProjectGuardResponse, query: AuditLogQueryDto = {}) {
    return this.auditLogsService.getProjectActivityLogs(membership.projectId, query);
  }

  async expireInvite(token: string, userData: User, projectId: number) {
    try {
      const invite = await this.drizzleService.db
        .select({
          invite: projectInvites,
        })
        .from(projectInvites)
        .where(
          and(
            eq(projectInvites.token, token),
            eq(projectInvites.status, 'pending'),
            eq(projectInvites.projectId, projectId),
          )
        )
        .then(results => results[0] || null);

      if (!invite) {
        return {
          message: 'Invitation not found or already processed',
          statusCode: 404,
          error: "not_found",
          data: null,
          code: 'invitation_not_found',
        };
      }

      await this.drizzleService.db
        .update(projectInvites)
        .set({
          status: 'discarded',
          discardedAt: new Date(),
          discardedById: userData.id,
          updatedAt: new Date()
        })
        .where(eq(projectInvites.id, invite.invite.id));
      this.auditLogsService.log('project_invite', {
        action: 'soft_delete',
        entityId: invite.invite.id,
        entityUid: invite.invite.token,
        userId: userData.id,
        projectId,
        newValues: {
          status: 'discarded',
          email: invite.invite.email,
        },
        source: 'web',
      });
      return {
        message: `Invitation discarded`,
        statusCode: 200,
        error: null,
        data: null,
        code: 'invite_declined',
      };
    } catch (error) {
      console.error('Error declining invite:', error);
      return {
        message: 'Failed to decline invitation',
        statusCode: 500,
        error: error.message || "internal_server_error",
        data: null,
        code: 'decline_invite_failed',
      };
    }
  }

  async getProjectInviteLink(memerShip: ProjectGuardResponse): Promise<any> {
    try {
      const inviteResult = await this.drizzleService.db
        .select({
          id: bulkInvite.uid,
          invitationlink: bulkInvite.token,
          domain_restriction: bulkInvite.emailDomainRestrictions,
          created_at: bulkInvite.createdAt,
          created_by: user.displayName,
        })
        .from(bulkInvite)
        .innerJoin(user, eq(bulkInvite.invitedById, user.id))
        .where(
          and(
            eq(bulkInvite.projectId, memerShip.projectId),
            isNull(bulkInvite.deletedAt)
          )
        )

      // A select always returns an array (empty when the project has no active
      // invite link yet), so an empty result is a valid "no link" state, not an
      // error.
      return inviteResult;

    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof NotFoundException) {
        throw error;
      }
      console.error('Error fetching project invite status:', error);
      throw new Error('Failed to fetch invitation details');
    }
  }

  async createInviteLink(membership: ProjectGuardResponse, data: any): Promise<any> {
    try {

      // Domain restriction is optional. When provided, validate and normalize
      // each domain. When omitted/empty, the link is open to anyone and the
      // domain check is skipped both here and when the invite is accepted.
      const restrictions = Array.isArray(data.restriction)
        ? data.restriction.map((el: string) => (el || '').trim()).filter(Boolean)
        : [];

      const normalizedRestrictions = restrictions.map((el: string) => {
        if (!isValidEmailDomain(el)) {
          throw new BadRequestException(`Invalid email domain: ${el}`);
        }
        return el.startsWith('@') ? el : '@' + el;
      });

      // An open link adds anyone who has it, so it must end. Nothing stopped
      // a link from being made to last for decades before.
      const expiryDate = new Date(data.expiry);
      const maxExpiry = Date.now() + INVITE_LINK_MAX_DAYS * 24 * 60 * 60 * 1000;
      if (Number.isNaN(expiryDate.getTime()) || expiryDate.getTime() <= Date.now()) {
        throw new BadRequestException('Pick an expiry date in the future.');
      }
      if (expiryDate.getTime() > maxExpiry) {
        throw new BadRequestException(`An invite link can last at most ${INVITE_LINK_MAX_DAYS} days.`);
      }


      const result = await this.drizzleService.db
        .insert(bulkInvite)
        .values({
          projectId: membership.projectId,
          invitedById: membership.userId,
          token: uuidv4(),
          uid: generateUid('invi'),
          projectRole: 'contributor',
          expiresAt: expiryDate,
          message: '',
          emailDomainRestrictions: normalizedRestrictions
        })
        .returning();

      if (!result) {
        throw ''
      }

      return {
        message: 'Invitation Link Created',
        statusCode: 201,
        error: null,
        data: {
          uid: result[0].uid,
          link: result[0].token
        },
        code: 'invitation_link_created',
      };
    } catch (error) {
      return {
        message: 'Failed to created invitation link',
        statusCode: 500,
        error: error.message || "internal_server_error",
        data: null,
        code: 'invitation_send_failed',
      };
    }
  }

  async removeInviteLink(myMembership: ProjectGuardResponse, uid: string) {
    try {
      if (!myMembership || !['owner', 'admin'].includes(myMembership.role)) {
        return {
          message: 'You do not have permission to remove members',
          statusCode: 403,
          error: "forbidden",
          data: null,
          code: 'remove_member_permission_denied',
        };
      }

      const [updated] = await this.drizzleService.db
        .update(bulkInvite)
        .set({ deletedAt: new Date(), expiresAt: new Date(), discardedAt: new Date(), discardedById: myMembership.userId })
        .where(
          and(
            eq(bulkInvite.uid, uid),
            eq(bulkInvite.projectId, myMembership.projectId),
          )
        )
        .returning({ id: bulkInvite.id });

      if (!updated) {
        return {
          message: 'Link not found',
          statusCode: 404,
          error: 'not_found',
          data: null,
          code: 'invite_link_not_found',
        };
      }

      return {
        message: 'Link removed successfully',
        statusCode: 200,
        error: null,
        data: { success: true },
        code: 'member_removed',
      };
    } catch (error) {
      return {
        message: 'Failed to remove link',
        statusCode: 500,
        error: error.message || "internal_server_error",
        data: null,
        code: 'remove_member_failed',
      };
    }
  }

  async getProjectInviteStatus(token: string, email: string): Promise<ProjectInviteStatusResponse> {
    try {
      const inviteResult = await this.drizzleService.db
        .select({
          invite: {
            uid: projectInvites.uid,
            email: projectInvites.email,
            role: projectInvites.projectRole,
            message: projectInvites.message,
            status: projectInvites.status,
            expiresAt: projectInvites.expiresAt,
            createdAt: projectInvites.createdAt,
            projectId: projectInvites.projectId,
          },
          project: {
            uid: project.uid,
            name: project.name,
            description: project.description,
            slug: project.slug,
            country: project.country,
            image: project.image,
          },
          invitedBy: {
            uid: user.uid,
            name: user.displayName,
            email: user.email,
            displayName: user.displayName,
            image: user.image,
          }
        })
        .from(projectInvites)
        .innerJoin(project, eq(projectInvites.projectId, project.id))
        .innerJoin(user, eq(projectInvites.invitedById, user.id))
        // An invite to a deleted project must not add anyone to it.
        .where(and(eq(projectInvites.token, token), isNull(project.deletedAt)))
        .orderBy(desc(projectInvites.createdAt))
        .limit(1);
      if (!inviteResult.length) {
        throw new NotFoundException({
          message: "We couldn't find this invitation. The link may be invalid or the invitation may have been removed.",
          code: 'invitation_not_found',
        });
      }

      const result = inviteResult[0];

      // Verify the logged-in account matches the account the invite was sent to.
      // Use 403 (not 401) so the mobile client does not treat this as an expired
      // token and trigger a refresh-and-retry loop.
      if (result.invite.email.toLowerCase() !== email.toLowerCase()) {
        throw new ForbiddenException({
          message: 'This invitation is not meant for this account. Please log in with the account it was sent to and try again.',
          code: 'email_mismatch',
        });
      }

      // Check if invite is expired
      const now = new Date();
      const isExpired = result.invite.expiresAt < now;

      // Prepare and return response data
      return {
        uid: result.invite.uid,
        email: result.invite.email,
        role: result.invite.role,
        message: result.invite.message,
        status: result.invite.status,
        expiresAt: result.invite.expiresAt,
        createdAt: result.invite.createdAt,
        isExpired,
        project: {
          uid: result.project.uid,
          name: result.project.name,
          description: result.project.description,
          slug: result.project.slug,
          country: result.project.country,
          image: result.project.image,
        },
        invitedBy: {
          uid: result.invitedBy.uid,
          name: result.invitedBy.name,
          email: result.invitedBy.email,
          displayName: result.invitedBy.displayName,
          image: result.invitedBy.image,
        }
      };

    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      console.error('Error fetching project invite status:', error);
      throw new InternalServerErrorException({
        message: 'Something went wrong while loading the invitation. Please try again.',
        code: 'invite_status_failed',
      });
    }
  }




  async acceptInvite(token: string, userId: number, email: string, userData: User) {
    try {
      const invite = await this.drizzleService.db
        .select({
          invite: projectInvites,
          project: project,
          inviter: user,
          workspace: workspace,
        })
        .from(projectInvites)
        .innerJoin(project, eq(projectInvites.projectId, project.id))
        .innerJoin(workspace, eq(project.workspaceId, workspace.id))
        .innerJoin(user, eq(projectInvites.invitedById, user.id))
        // An invite to a deleted project must not add anyone to it.
        .where(and(eq(projectInvites.token, token), isNull(project.deletedAt)))
        .orderBy(desc(projectInvites.createdAt))
        .limit(1)
        .then(results => results[0] || null);

      if (!invite) {
        return {
          message: "We couldn't find this invitation. The link may be invalid or the invitation may have been removed.",
          statusCode: 404,
          error: "not_found",
          data: null,
          code: 'invitation_not_found',
        };
      }

      // The invite is tied to a specific email. If the logged-in account is
      // different, tell the user to switch accounts rather than failing vaguely.
      if (invite.invite.email.toLowerCase() !== email.toLowerCase()) {
        return {
          message: 'This invitation is not meant for this account. Please log in with the account it was sent to and try again.',
          statusCode: 403,
          error: "forbidden",
          data: null,
          code: 'email_mismatch',
        };
      }

      // Already accepted, declined, or cancelled.
      if (invite.invite.status !== 'pending') {
        return {
          message: 'This invitation is no longer available. It may have already been used, declined, or cancelled.',
          statusCode: 409,
          error: "conflict",
          data: null,
          code: 'invitation_not_pending',
        };
      }

      if (new Date(invite.invite.expiresAt) < new Date()) {
        // await this.drizzleService.db TODO: Expire invite here
        //   .update(projectInvites)
        //   .set({status:new Date(),})
        //   .innerJoin(project, eq(projectInvites.projectId, project.id))
        //   .innerJoin(workspace, eq(project.workspaceId, workspace.id))
        //   .innerJoin(user, eq(projectInvites.invitedById, user.id))
        //   .where(
        //     and(
        //       eq(projectInvites.token, token),
        //       eq(projectInvites.email, email),
        //       eq(projectInvites.status, 'pending'),
        //     )
        //   )
        return {
          message: 'This invitation has expired. Please ask the project owner to send you a new invite.',
          statusCode: 400,
          error: "expired",
          data: null,
          code: 'invitation_expired',
        };
      }

      // Check existing memberships in parallel
      const [existingProjectMember, existingWorkspaceMember] = await Promise.all([
        this.drizzleService.db
          .select()
          .from(projectMember)
          .where(
            and(
              eq(projectMember.projectId, invite.invite.projectId),
              eq(projectMember.userId, userId),
              isNull(projectMember.deletedAt),
            )
          )
          .then(results => results[0] || null),

        this.drizzleService.db
          .select()
          .from(workspaceMember)
          .where(
            and(
              eq(workspaceMember.workspaceId, invite.workspace.id),
              eq(workspaceMember.userId, userId),
            )
          )
          .then(results => results[0] || null)
      ]);

      if (existingProjectMember) {
        return {
          message: 'You are already a member of this project.',
          statusCode: 409,
          error: "conflict",
          data: null,
          code: 'already_member',
        };
      }

      const result = await this.drizzleService.db.transaction(async (tx) => {
        if (!existingWorkspaceMember) {
          await tx
            .insert(workspaceMember)
            .values({
              uid: generateUid('workmem'),
              workspaceId: invite.workspace.id,
              userId: userId,
              role: 'member',
              status: 'active',
              joinedAt: new Date(),
            });
        }

        const [membership] = await tx
          .insert(projectMember)
          .values({
            projectId: invite.invite.projectId,
            userId: userId,
            uid: generateUid('projmem'),
            projectRole: invite.invite.projectRole,
            joinedAt: new Date(),
            joinSource: 'invite',
          })
          // Someone removed earlier still owns a soft deleted row, and
          // (project_id, user_id) is unique, so re-joining has to revive that
          // row. The reset fields put it back to what a first-time join gets.
          .onConflictDoUpdate({
            target: [projectMember.projectId, projectMember.userId],
            set: {
              projectRole: invite.invite.projectRole,
              status: 'active',
              deletedAt: null,
              joinedAt: new Date(),
              updatedAt: new Date(),
              siteAccess: 'all_sites',
              restrictedSites: [],
              extraPermissions: null,
              joinSource: 'invite',
            },
          })
          .returning();

        // Repoint the user's primary project/workspace only now that membership
        // is actually being created. Doing this earlier (before the expiry check
        // and this insert) left the user pointed at a project they never joined
        // whenever the invite turned out to be expired.
        await tx.update(user).set({
          primaryProjectUid: invite.project.uid,
          primaryWorkspaceUid: invite.workspace.uid,
        }).where(eq(user.id, userId));

        await tx
          .update(projectInvites)
          .set({
            status: 'accepted',
            acceptedAt: new Date(),
            updatedAt: new Date()
          })
          .where(eq(projectInvites.id, invite.invite.id));

        return membership;
      });
      await this.userCacheService.invalidateUser(userData)

      // Use type cast for audit log to avoid Drizzle nested table type inference issues
      const inv = invite as any;
      this.auditLogsService.log('project_invite', {
        action: 'accept_invite',
        entityId: inv.invite.id,
        entityUid: inv.invite.token,
        userId,
        projectId: inv.invite.projectId,
        newValues: {
          projectName: inv.project.name,
          role: inv.invite.projectRole,
          email: inv.invite.email,
        },
        source: 'web',
      });

      return {
        message: `You have successfully joined ${invite.project.name}`,
        statusCode: 200,
        error: null,
        data: {
          projectId: invite.project.id,
          workspaceId: invite.workspace.id,
          projectRole: result.projectRole,
          addedToWorkspace: !existingWorkspaceMember,
        },
        code: 'invite_accepted',
      };
    } catch (error) {
      console.error('Error accepting invite:', error);
      return {
        message: 'Something went wrong while accepting the invitation. Please try again.',
        statusCode: 500,
        error: error.message || "internal_server_error",
        data: null,
        code: 'accept_invite_failed',
      };
    }
  }

  async declineInvite(token: string, email: string, userData: User) {
    try {
      const invite = await this.drizzleService.db
        .select({
          invite: projectInvites,
          project: project,
          inviter: user,
        })
        .from(projectInvites)
        .innerJoin(project, eq(projectInvites.projectId, project.id))
        .innerJoin(user, eq(projectInvites.invitedById, user.id))
        .where(
          and(
            eq(projectInvites.token, token),
            eq(sql`lower(${projectInvites.email})`, email.toLowerCase()),
            eq(projectInvites.status, 'pending'),
          )
        )
        .then(results => results[0] || null);

      if (!invite) {
        return {
          message: 'Invitation not found or already processed',
          statusCode: 404,
          error: "not_found",
          data: null,
          code: 'invitation_not_found',
        };
      }

      const declinedInvite = invite as any;
      await this.drizzleService.db
        .update(projectInvites)
        .set({
          status: 'declined',
          updatedAt: new Date()
        })
        .where(eq(projectInvites.id, declinedInvite.invite.id));

      this.auditLogsService.log('project_invite', {
        action: 'decline_invite',
        entityId: declinedInvite.invite.id,
        entityUid: declinedInvite.invite.token,
        userId: userData.id,
        projectId: declinedInvite.invite.projectId,
        newValues: { status: 'declined', email },
        source: 'web',
      });

      this.notificationService.createNotification(
        {
          userId: invite.inviter.id,
          type: NotificationType.INVITE,
          title: 'Invitation Decline',
          message: `Project Invites declined by ${email}.`

        })
      return {
        message: `You have declined the invitation to join ${invite.project.name}`,
        statusCode: 200,
        error: null,
        data: null,
        code: 'invite_declined',
      };
    } catch (error) {
      console.error('Error declining invite:', error);
      return {
        message: 'Failed to decline invitation',
        statusCode: 500,
        error: error.message || "internal_server_error",
        data: null,
        code: 'decline_invite_failed',
      };
    }
  }

  async updateMemberRole(
    memberId: string,
    myMembership: ProjectGuardResponse,
    updateRoleDto: UpdateProjectRoleDto,
    projectUid: string,
  ) {
    try {
      if (!myMembership || !['owner', 'admin'].includes(myMembership.role)) {
        return {
          message: 'You do not have permission to update member roles',
          statusCode: 403,
          error: "forbidden",
          data: null,
          code: 'update_role_permission_denied',
        };
      }

      // Find the member to update
      const memberQuery = await this.drizzleService.db
        .select({
          member: projectMember,
          user: user,
        })
        .from(projectMember)
        .innerJoin(user, eq(user.uid, memberId))
        .where(
          and(
            eq(projectMember.projectId, myMembership.projectId),
            eq(projectMember.userId, user.id),
            isNull(projectMember.deletedAt)
          )
        );

      if (memberQuery.length === 0) {
        return {
          message: 'Member not found in this project',
          statusCode: 404,
          error: "not_found",
          data: null,
          code: 'member_not_found',
        };
      }

      const memberToUpdate = memberQuery[0];

      // Cannot change owner's role
      if (memberToUpdate.member.projectRole === 'owner') {
        return {
          message: 'Cannot change the role of the project owner',
          statusCode: 403,
          error: "forbidden",
          data: null,
          code: 'cannot_change_owner_role',
        };
      }

      // Admin cannot change another admin's role (only owner can)
      if (myMembership.role === 'admin' && memberToUpdate.member.projectRole === 'admin') {
        return {
          message: 'Admin cannot change another admin\'s role',
          statusCode: 403,
          error: "forbidden",
          data: null,
          code: 'admin_cannot_change_admin_role',
        };
      }

      // Same role: nothing to write, and nothing to report as a change.
      if (memberToUpdate.member.projectRole === updateRoleDto.role) {
        return {
          message: 'Member already has this role',
          statusCode: 200,
          error: null,
          data: {
            userId: memberId,
            name: memberToUpdate.user.displayName,
            email: memberToUpdate.user.email,
            role: memberToUpdate.member.projectRole,
          },
          code: 'member_role_unchanged',
        };
      }

      // Update role. Only the membership changes: the member's home project and
      // workspace (user.primary*) are theirs and stay as they are.
      // Extra rights (approve, add site, ...) end with a move to observer. Also
      // cleared on the way up, so rights left from before cannot come back.
      const clearsExtraRights =
        updateRoleDto.role === 'observer' || memberToUpdate.member.projectRole === 'observer';
      const [result] = await this.drizzleService.db
        .update(projectMember)
        .set({
          projectRole: updateRoleDto.role,
          ...(clearsExtraRights && { extraPermissions: [] }),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(projectMember.projectId, myMembership.projectId),
            eq(projectMember.userId, memberToUpdate.user.id)
          )
        )
        .returning();

      // Same as removal: the guard answers from a cached membership, so the new
      // role only takes effect once that entry is dropped.
      await this.projectCacheService.invalidateUserProject(projectUid, memberToUpdate.user.id)

      const m = memberToUpdate as any;
      this.auditLogsService.log('project_member', {
        action: 'role_change',
        entityId: result.id,
        userId: myMembership.userId,
        projectId: myMembership.projectId,
        oldValues: {
          role: m.member.projectRole,
          memberEmail: m.user.email,
          ...(clearsExtraRights && m.member.extraPermissions?.length && { extraPermissions: m.member.extraPermissions }),
        },
        // As above: userId is the admin who made the change, so the member is
        // named here for the activity feed.
        newValues: {
          role: result.projectRole,
          memberUid: m.user.uid,
          memberName: m.user.displayName,
          memberEmail: m.user.email,
        },
        source: 'web',
      });

      return {
        message: 'Member role updated successfully',
        statusCode: 200,
        error: null,
        data: {
          userId: memberId,
          name: memberToUpdate.user.displayName,
          email: memberToUpdate.user.email,
          role: result.projectRole,
        },
        code: 'member_role_updated',
      };
    } catch (error) {
      console.error('Error updating member role:', error);
      return {
        message: 'Failed to update member role',
        statusCode: 500,
        error: error.message || "internal_server_error",
        data: null,
        code: 'update_member_role_failed',
      };
    }
  }

  async updateMemberExtraPermissions(memberUserUid: string, myMembership: ProjectGuardResponse, dto: UpdateExtraPermissionsDto) {
    try {
      if (!myMembership || !['owner', 'admin'].includes(myMembership.role)) {
        return {
          message: 'You do not have permission to update extra permissions',
          statusCode: 403,
          error: 'forbidden',
          data: null,
          code: 'update_extra_permissions_denied',
        };
      }
      // On platform projects, approval rights are controlled by the workspace
      // owner (or a superadmin). A project admin cannot grant approval
      // permissions there, so restrict this change accordingly.
      const isPlatform = await this.isPlatformProject(myMembership.projectId);
      if (isPlatform) {
        const [caller] = await this.drizzleService.db
          .select({ type: user.type })
          .from(user)
          .where(eq(user.id, myMembership.userId))
          .limit(1);
        const isSuperAdmin = caller?.type === 'superadmin';
        const isWorkspaceOwner = await this.isWorkspaceOwnerForProject(
          myMembership.projectId,
          myMembership.userId,
        );
        if (!isSuperAdmin && !isWorkspaceOwner) {
          return {
            message: 'On platform projects, only the workspace owner can change approval permissions',
            statusCode: 403,
            error: 'forbidden',
            data: null,
            code: 'platform_extra_permissions_workspace_owner_only',
          };
        }
      }
      const [targetUser] = await this.drizzleService.db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.uid, memberUserUid))
        .limit(1);
      if (!targetUser) {
        return { message: 'User not found', statusCode: 404, error: 'not_found', data: null };
      }
      const [updated] = await this.drizzleService.db
        .update(projectMember)
        .set({ extraPermissions: dto.extraPermissions, updatedAt: new Date() })
        .where(
          and(
            eq(projectMember.projectId, myMembership.projectId),
            eq(projectMember.userId, targetUser.id),
          )
        )
        .returning({ uid: projectMember.uid, extraPermissions: projectMember.extraPermissions });
      if (!updated) {
        return { message: 'Member not found in this project', statusCode: 404, error: 'not_found', data: null };
      }
      // The guard reads a cached membership (MEDIUM TTL, ~50 min), so a
      // revoked approve_intervention stayed usable until it expired.
      const [projectRow] = await this.drizzleService.db
        .select({ uid: project.uid })
        .from(project)
        .where(eq(project.id, myMembership.projectId))
        .limit(1);
      if (projectRow) await this.projectCacheService.invalidateUserProject(projectRow.uid, targetUser.id);
      return { message: 'Extra permissions updated', statusCode: 200, data: updated };
    } catch (error) {
      return { message: error.message || 'Internal server error', statusCode: 500, error: 'internal_server_error', data: null };
    }
  }

  async removeMember(memberId: string, myMembership: ProjectGuardResponse, currentUser: User, projectUid: string) {
    try {


      if (!myMembership || !['owner', 'admin'].includes(myMembership.role)) {
        return {
          message: 'You do not have permission to remove members',
          statusCode: 403,
          error: "forbidden",
          data: null,
          code: 'remove_member_permission_denied',
        };
      }


      // Find the member to remove
      const memberQuery = await this.drizzleService.db
        .select()
        .from(projectMember)
        .innerJoin(user, eq(user.uid, memberId))
        .where(
          and(
            eq(projectMember.projectId, myMembership.projectId),
            eq(projectMember.userId, user.id),
            // Already removed is not a member, so a second removal is a 404
            // rather than another "removed successfully".
            isNull(projectMember.deletedAt),
          )
        );

      if (memberQuery.length === 0) {
        return {
          message: 'Member not found in this project',
          statusCode: 404,
          error: "not_found",
          data: null,
          code: 'member_not_found',
        };
      }

      const memberToRemove = memberQuery[0];

      // Cannot remove the owner
      if (memberToRemove.project_member.projectRole === 'owner') {
        return {
          message: 'Cannot remove the project owner',
          statusCode: 403,
          error: "forbidden",
          data: null,
          code: 'cannot_remove_owner',
        };
      }

      // Admin cannot remove another admin (only owner can)
      if (memberToRemove.project_member.projectRole === 'admin' && myMembership.role === 'admin') {
        return {
          message: 'Admin cannot remove another admin',
          statusCode: 403,
          error: "forbidden",
          data: null,
          code: 'admin_cannot_remove_admin',
        };
      }

      const removedAt = new Date();
      await this.drizzleService.db
        .update(projectMember)
        .set({
          deletedAt: removedAt,
          status: 'inactive',
          updatedAt: removedAt,
        })
        .where(
          and(
            eq(projectMember.projectId, myMembership.projectId),
            eq(projectMember.userId, memberToRemove.user.id),
            isNull(projectMember.deletedAt)
          )
        );

      // Where the removed member lands next. This used to read currentUser, so
      // removing someone repointed the remover's own primary project instead of
      // theirs.
      const removedUserId = memberToRemove.user.id;
      const otherProjects = await this.drizzleService.db
        .select({
          projectUid: project.uid,
          workspaceUid: workspace.uid,
          isPrimary: project.isPrimary,
          isPersonal: project.isPersonal,
          updatedAt: project.updatedAt,
          projectId: project.id
        })
        .from(projectMember)
        .innerJoin(project, eq(project.id, projectMember.projectId))
        .innerJoin(workspace, eq(workspace.id, project.workspaceId))
        .where(
          and(
            eq(projectMember.userId, removedUserId),
            eq(project.isActive, true), // Only active projects
            eq(projectMember.status, 'active'), // Only active memberships
            isNull(projectMember.deletedAt), // Membership not removed
            isNull(project.deletedAt), // Not soft deleted
            ne(project.id, myMembership.projectId) // Exclude the project being removed
          )
        )
        .orderBy(
          // Prioritize: primary projects first, then personal, then most recent
          desc(project.isPrimary),
          desc(project.isPersonal),
          desc(project.updatedAt)
        );

      if (!otherProjects || otherProjects.length === 0) {
        // No other projects, clear primary references
        await this.drizzleService.db
          .update(user)
          .set({
            primaryProjectUid: null,
            primaryWorkspaceUid: null
          })
          .where(eq(user.id, removedUserId));
      } else {
        // Set the highest priority project as primary
        const newPrimaryProject = otherProjects[0];
        await this.drizzleService.db
          .update(user)
          .set({
            primaryWorkspaceUid: newPrimaryProject.workspaceUid,
            primaryProjectUid: newPrimaryProject.projectUid
          })
          .where(eq(user.id, removedUserId));
      }
      await this.userCacheService.invalidateUser({ auth0Id: memberToRemove.user.auth0Id })
      // The guard reads a cached membership, so without this the removed member
      // keeps their old role until the cache entry expires on its own.
      await this.projectCacheService.invalidateUserProject(projectUid, removedUserId)

      const mr = memberToRemove as any;
      this.auditLogsService.log('project_member', {
        action: 'delete',
        entityId: mr.project_member?.id ?? 0,
        entityUid: mr.project_member?.uid,
        userId: currentUser.id,
        projectId: myMembership.projectId,
        // userId is who removed them. The team activity feed needs who was
        // removed, so carry that here too.
        oldValues: {
          memberUid: mr.user?.uid,
          memberName: mr.user?.displayName,
          memberEmail: mr.user?.email,
          role: mr.project_member?.projectRole,
        },
        source: 'web',
      });

      return {
        message: 'Member removed successfully',
        statusCode: 200,
        error: null,
        data: { success: true },
        code: 'member_removed',
      };
    } catch (error) {
      console.error('Error removing member:', error);
      return {
        message: 'Failed to remove member',
        statusCode: 500,
        error: error.message || "internal_server_error",
        data: null,
        code: 'remove_member_failed',
      };
    }
  }

  async getProjectSingleLinkStatus(token: string): Promise<ProjectInviteStatusResponse> {
    try {
      const inviteResult = await this.drizzleService.db
        .select({
          invite: {
            uid: bulkInvite.uid,
            email: bulkInvite.emailDomainRestrictions,
            role: bulkInvite.projectRole,
            message: bulkInvite.message,
            status: bulkInvite.status,
            expiresAt: bulkInvite.expiresAt,
            createdAt: bulkInvite.createdAt,
            projectId: bulkInvite.projectId,
          },
          project: {
            uid: project.uid,
            name: project.name,
            description: project.description,
            slug: project.slug,
            country: project.country,
            image: project.image,
          },
          invitedBy: {
            uid: user.uid,
            name: user.displayName,
            email: user.email,
            displayName: user.displayName,
            image: user.image,
          }
        })
        .from(bulkInvite)
        .innerJoin(project, eq(bulkInvite.projectId, project.id))
        .innerJoin(user, eq(bulkInvite.invitedById, user.id))
        .where(eq(bulkInvite.token, token))

      if (!inviteResult.length) {
        throw new NotFoundException({
          message: 'This invite link is invalid or has been removed.',
          code: 'invitation_not_found',
        });
      }

      const result = inviteResult[0];


      // Check if invite is expired
      const now = new Date();
      const isExpired = result.invite.expiresAt < now;

      // Prepare and return response data
      return {
        uid: result.invite.uid,
        email: '',
        role: result.invite.role,
        message: result.invite.message,
        status: result.invite.status || '',
        expiresAt: result.invite.expiresAt,
        createdAt: result.invite.createdAt || new Date(),
        isExpired,
        project: {
          uid: result.project.uid,
          name: result.project.name,
          description: result.project.description,
          slug: result.project.slug,
          country: result.project.country,
          image: result.project.image,
        },
        invitedBy: {
          uid: result.invitedBy.uid,
          name: result.invitedBy.name,
          email: result.invitedBy.email,
          displayName: result.invitedBy.displayName,
          image: result.invitedBy.image,
        }
      };

    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      console.error('Error fetching project invite status:', error);
      throw new InternalServerErrorException({
        message: 'Something went wrong while loading the invitation. Please try again.',
        code: 'invite_status_failed',
      });
    }
  }

  async acceptLinkInvite(token: string, userId: number, email: string, userData: User) {
    try {
      // Get bulk invite with project and workspace details in single query
      const invite = await this.drizzleService.db
        .select({
          invite: bulkInvite,
          project: project,
          inviter: user,
          workspace: workspace,
        })
        .from(bulkInvite)
        .innerJoin(project, eq(bulkInvite.projectId, project.id))
        .innerJoin(workspace, eq(project.workspaceId, workspace.id))
        .innerJoin(user, eq(bulkInvite.invitedById, user.id))
        .where(
          and(
            eq(bulkInvite.token, token),
            eq(bulkInvite.status, 'pending'), // Add status check
            // A link to a deleted project must not add anyone to it.
            isNull(project.deletedAt)
          )
        )
        .then(results => results[0] || null);

      if (!invite) {
        return {
          message: 'This invite link is invalid or is no longer active.',
          statusCode: 404,
          error: "not_found",
          data: null,
          code: 'invitation_not_found',
        };
      }

      if (new Date(invite.invite.expiresAt) < new Date()) {
        return {
          message: 'This invite link has expired. Please ask the project owner for a new link.',
          statusCode: 400,
          error: "expired",
          data: null,
          code: 'invitation_expired',
        };
      }

      // Check domain restriction if exists
      if (invite.invite.emailDomainRestrictions && invite.invite.emailDomainRestrictions.length > 0) {
        try {
          const emailDomain = email.substring(email.indexOf('@'));
          if (!invite.invite.emailDomainRestrictions.includes(emailDomain)) {
            return {
              message: 'This invite link is restricted to a different email domain, so this account cannot join. Please log in with an allowed account.',
              statusCode: 403,
              error: "forbidden",
              data: null,
              code: 'domain_not_authorized',
            };
          }
        } catch (error) {
          return {
            message: "We couldn't read your email address. Please try logging in again.",
            statusCode: 400,
            error: "bad_request",
            data: null,
            code: 'invalid_email',
          };
        }
      }

      // Check existing memberships in parallel
      const [existingProjectMember, existingWorkspaceMember] = await Promise.all([
        this.drizzleService.db
          .select()
          .from(projectMember)
          .where(
            and(
              eq(projectMember.projectId, invite.invite.projectId),
              eq(projectMember.userId, userId),
              isNull(projectMember.deletedAt),
            )
          )
          .then(results => results[0] || null),
        this.drizzleService.db
          .select()
          .from(workspaceMember)
          .where(
            and(
              eq(workspaceMember.workspaceId, invite.workspace.id),
              eq(workspaceMember.userId, userId),
            )
          )
          .then(results => results[0] || null)
      ]);

      if (existingProjectMember) {
        return {
          message: 'You are already a member of this project.',
          statusCode: 409,
          error: "conflict",
          data: null,
          code: 'already_member',
        };
      }


      // Use transaction to ensure data consistency
      const result = await this.drizzleService.db.transaction(async (tx) => {
        // Count the use first, atomically. `max_uses` (default 100) was stored
        // but never checked, so a leaked link let anyone join, forever.
        const [counted] = await tx
          .update(bulkInvite)
          .set({ currentUses: sql`coalesce(${bulkInvite.currentUses}, 0) + 1` })
          .where(and(
            eq(bulkInvite.id, invite.invite.id),
            isNull(bulkInvite.deletedAt),
            sql`(${bulkInvite.maxUses} IS NULL OR coalesce(${bulkInvite.currentUses}, 0) < ${bulkInvite.maxUses})`,
          ))
          .returning({ id: bulkInvite.id });
        if (!counted) return null;

        // Add to workspace if not already a member
        if (!existingWorkspaceMember) {
          await tx
            .insert(workspaceMember)
            .values({
              uid: generateUid('workmem'),
              workspaceId: invite.workspace.id,
              userId: userId,
              role: 'member', // default workspace role
              status: 'active',
              joinedAt: new Date(),
            });
        }

        // Add user as project member
        const [membership] = await tx
          .insert(projectMember)
          .values({
            projectId: invite.invite.projectId,
            userId: userId,
            uid: generateUid('projmem'),
            projectRole: invite.invite.projectRole,
            joinedAt: new Date(),
            bulkInviteId: invite.invite.id,
            // Every new member gets all of the project's sites, whichever way
            // they join. Admins can narrow it afterwards.
            siteAccess: 'all_sites',
            restrictedSites: [],
            joinSource: 'link',
          })
          // See the single-invite accept: a removed member's row is revived,
          // never duplicated.
          .onConflictDoUpdate({
            target: [projectMember.projectId, projectMember.userId],
            set: {
              projectRole: invite.invite.projectRole,
              status: 'active',
              deletedAt: null,
              joinedAt: new Date(),
              updatedAt: new Date(),
              bulkInviteId: invite.invite.id,
              siteAccess: 'all_sites',
              restrictedSites: [],
              extraPermissions: null,
              joinSource: 'link',
            },
          })
          .returning();

        return membership;
      });

      if (!result) {
        return {
          message: 'This invite link has been used the most times it allows. Ask the project owner for a new link.',
          statusCode: 410,
          error: 'gone',
          data: null,
          code: 'invitation_link_used_up',
        };
      }

      await this.drizzleService.db.update(user).set({
        primaryProjectUid: invite.project.uid,
        primaryWorkspaceUid: invite.workspace.uid
      }).where(eq(user.id, userId))

      await this.drizzleService.db.update(projectInvites).set({
        status: 'discarded',
        discardedAt: new Date(),
        discardedById: invite.inviter.id,
        updatedAt: new Date()
      }).where(
        and(
          eq(sql`lower(${projectInvites.email})`, email.toLowerCase()),
          eq(projectInvites.projectId, invite.invite.projectId),
          eq(projectInvites.status, 'pending')
        )
      )
      await this.userCacheService.invalidateUser(userData)
      this.auditLogsService.log('bulk_invite', {
        action: 'accept_invite',
        entityId: invite.invite.id,
        entityUid: invite.invite.token,
        userId,
        projectId: invite.invite.projectId,
        newValues: {
          projectName: invite.project.name,
          role: result.projectRole,
          email,
          inviteType: 'bulk_link',
        },
        source: 'web',
      });
      return {
        message: `You have successfully joined ${invite.project.name}`,
        statusCode: 200,
        error: null,
        data: {
          projectId: invite.project.id,
          workspaceId: invite.workspace.id,
          projectRole: result.projectRole,
          addedToWorkspace: !existingWorkspaceMember,
          inviteType: 'bulk_link',
        },
        code: 'invite_accepted',
      };
    } catch (error) {
      console.error('Error accepting link invite:', error);
      return {
        message: 'Something went wrong while accepting the invitation. Please try again.',
        statusCode: 500,
        error: error.message || "internal_server_error",
        data: null,
        code: 'accept_invite_failed',
      };
    }
  }



  async findOne(projectId: number) {
    try {
      const projectQuery = await this.drizzleService.db
        .select({
          uid: project.uid,
          slug: project.slug,
          name: project.name,
          type: project.type,
          ecosystem: project.ecosystem,
          scale: project.scale,
          target: project.target,
          website: project.website,
          description: project.description,
          purpose: project.purpose,
          classification: project.classification,
          image: project.image,
          videoUrl: project.videoUrl,
          country: project.country,
          originalGeometry: project.originalGeometry,
          isActive: project.isActive,
          isPublic: project.isPublic,
          isPersonal: project.isPersonal,
          intensity: project.intensity,
          revisionPeriodicity: project.revisionPeriodicity,
          metadata: project.metadata,
          createdById: project.createdById,
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
          location: project.originalGeometry,
          status: project.status,
          approvalBoardEnabled: project.approvalBoardEnabled,
          approvalSettings: project.approvalSettings,
          apiEnabled: project.apiEnabled,
          workspace: {
            uid: workspace.uid,
            name: workspace.name,
            slug: workspace.slug,
            type: workspace.type,
          },
        })
        .from(project)
        .leftJoin(workspace, eq(project.workspaceId, workspace.id))
        .where(eq(project.id, projectId));

      if (projectQuery.length === 0) {
        return {
          message: 'Project not found',
          statusCode: 404,
          error: "not_found",
          data: null,
          code: 'project_not_found',
        };
      }

      return {
        message: 'Project details fetched successfully',
        statusCode: 200,
        error: null,
        data: projectQuery[0],
        code: 'project_details_fetched',
      };
    } catch (error) {
      console.error('Error fetching project details:', error);
      return {
        message: 'Failed to fetch project details',
        statusCode: 500,
        error: error.message || "internal_server_error",
        data: null,
        code: 'project_details_fetch_failed',
      };
    }
  }

  async updateProject(
    projectId: number,
    updateProjectDto: UpdateProjectDto | PatchProjectDto,
    userId: number
  ): Promise<ServiceResponse> {
    try {
      // A taken slug used to surface as a raw unique-constraint error.
      const requestedSlug = (updateProjectDto as { slug?: unknown }).slug;
      if (typeof requestedSlug === 'string' && requestedSlug.trim()) {
        const [taken] = await this.drizzleService.db
          .select({ id: project.id })
          .from(project)
          .where(and(eq(project.slug, requestedSlug.trim()), ne(project.id, projectId)))
          .limit(1);
        if (taken) {
          return {
            message: 'This project address is already in use. Pick another one.',
            statusCode: 409,
            error: 'conflict',
            data: null,
            code: 'project_slug_taken',
          };
        }
      }
      // Prepare update data with proper cleaning
      const updateData = await this.prepareUpdateData(updateProjectDto);

      // If no valid data to update after cleaning, return early
      if (Object.keys(updateData).length === 0) {
        return {
          message: 'No valid data provided for update',
          statusCode: 400,
          error: 'bad_request',
          data: null,
          code: 'no_update_data',
        };
      }

      // Perform the update
      const [updatedProject] = await this.drizzleService.db
        .update(project)
        .set(updateData)
        .where(eq(project.id, projectId))
        .returning();

      if (!updatedProject) {
        return {
          message: 'Failed to update project',
          statusCode: 500,
          error: 'internal_server_error',
          data: null,
          code: 'project_update_failed',
        };
      }

      this.auditLogsService.log('project', {
        action: 'update',
        entityId: projectId,
        entityUid: updatedProject.uid,
        userId,
        projectId,
        newValues: { ...updateData },
        source: 'web',
      });

      return {
        message: 'Project updated successfully',
        statusCode: 200,
        error: null,
        data: updatedProject,
        code: 'project_updated',
      };
    } catch (error) {
      console.error('Error updating project:', error);
      return {
        message: 'Failed to update project',
        statusCode: 500,
        error: error.message || 'internal_server_error',
        data: null,
        code: 'project_update_failed',
      };
    }
  }

  /**
   * Prepare update data by cleaning and transforming the DTO
   * @param updateProjectDto - The update DTO
   * @returns Promise<object>
   */
  private async prepareUpdateData(updateProjectDto: UpdateProjectDto | PatchProjectDto): Promise<any> {
    const updateData: any = {};

    // Define field mappings and their expected types/handlers
    const fieldHandlers = {
      // String fields
      name: (value: any) => this.cleanStringValue(value),
      slug: (value: any) => this.cleanStringValue(value),
      description: (value: any) => this.cleanStringValue(value),
      purpose: (value: any) => this.cleanStringValue(value),
      type: (value: any) => this.cleanStringValue(value),
      ecosystem: (value: any) => this.cleanStringValue(value),
      scale: (value: any) => this.cleanStringValue(value),
      classification: (value: any) => this.cleanStringValue(value),
      website: (value: any) => this.cleanUrlValue(value),
      videoUrl: (value: any) => this.cleanUrlValue(value),
      image: (value: any) => this.cleanStringValue(value),
      revisionPeriodicity: (value: any) => this.cleanStringValue(value),

      // Integer fields
      target: (value: any) => this.cleanIntegerValue(value),
      // Percentage of the sample trees to measure again.
      intensity: (value: any) => {
        const percent = value === '' ? null : this.cleanIntegerValue(value);
        return percent !== null && percent <= 100 ? percent : null;
      },

      // Country code (3 character string)
      country: (value: any) => this.cleanCountryCode(value),

      // Boolean fields
      isActive: (value: any) => this.cleanBooleanValue(value),
      isPublic: (value: any) => this.cleanBooleanValue(value),
      isPersonal: (value: any) => this.cleanBooleanValue(value),
      isPrimary: (value: any) => this.cleanBooleanValue(value),
      approvalBoardEnabled: (value: any) => this.cleanBooleanValue(value),
      approvalSettings: (value: any) => this.cleanApprovalSettingsValue(value),
      apiEnabled: (value: any) => this.cleanBooleanValue(value),

      // JSON fields
      metadata: (value: any) => this.cleanJsonValue(value),
      originalGeometry: (value: any) => this.cleanJsonValue(value),

      // Special handling for location (PostGIS geometry)
      location: (value: any) => this.handleLocationValue(value),
    };

    // Optional, nullable columns a person may clear. An explicit null or ''
    // for one of these clears it; anything else that cleans to null (a
    // javascript: link, a bad number) is still ignored rather than wiping the
    // stored value.
    const CLEARABLE = new Set([
      'description', 'purpose', 'website', 'videoUrl', 'classification', 'ecosystem',
      'scale', 'intensity', 'revisionPeriodicity', 'country', 'target', 'image',
    ]);

    // Process each field in the DTO
    Object.keys(updateProjectDto).forEach(key => {
      if (fieldHandlers[key]) {
        const raw = updateProjectDto[key];
        const cleanedValue = fieldHandlers[key](raw);
        if (cleanedValue !== null && cleanedValue !== undefined) {
          updateData[key] = cleanedValue;
        } else if (CLEARABLE.has(key) && (raw === null || raw === '')) {
          updateData[key] = null;
        }
      }
    });

    // Always update the updatedAt timestamp
    updateData.updatedAt = new Date();

    return updateData;
  }

  /**
   * Normalize approval settings into a complete, valid object. Missing fields
   * fall back to the defaults so a partial payload never corrupts the stored
   * shape.
   */
  private cleanApprovalSettingsValue(value: any): ProjectApprovalSettings | null {
    if (!value || typeof value !== 'object') return null;
    const sources = (value.sources && typeof value.sources === 'object') ? value.sources : {};
    const def = DEFAULT_PROJECT_APPROVAL_SETTINGS;
    return {
      sources: {
        web: typeof sources.web === 'boolean' ? sources.web : def.sources.web,
        bulk: typeof sources.bulk === 'boolean' ? sources.bulk : def.sources.bulk,
        mobile: typeof sources.mobile === 'boolean' ? sources.mobile : def.sources.mobile,
      },
      siteApprovalRequired:
        typeof value.siteApprovalRequired === 'boolean'
          ? value.siteApprovalRequired
          : def.siteApprovalRequired,
    };
  }

  /**
   * Clean string values - remove empty objects, null, undefined, empty strings
   */
  private cleanStringValue(value: any): string | null {
    if (value === null || value === undefined || value === '' ||
      (typeof value === 'object' && Object.keys(value).length === 0)) {
      return null;
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    }

    return null;
  }

  /**
   * Clean URL values with basic validation
   */
  private cleanUrlValue(value: any): string | null {
    const cleanedString = this.cleanStringValue(value);
    if (!cleanedString) return null;

    // http(s) only. `new URL` alone accepted javascript: and data: links,
    // which the Impact Page and workspace list then rendered as an href.
    try {
      const url = new URL(cleanedString);
      return url.protocol === 'http:' || url.protocol === 'https:' ? cleanedString : null;
    } catch {
      return null;
    }
  }

  /**
   * Clean integer values
   */
  private cleanIntegerValue(value: any): number | null {
    if (value === null || value === undefined ||
      (typeof value === 'object' && Object.keys(value).length === 0)) {
      return null;
    }

    const num = Number(value);
    if (isNaN(num) || !Number.isInteger(num) || num < 0) {
      return null;
    }

    return num;
  }

  /**
   * Clean country code (3 character string)
   */
  private cleanCountryCode(value: any): string | null {
    const cleanedString = this.cleanStringValue(value);
    if (!cleanedString) return null;

    // Country codes should be 3 characters
    if (cleanedString.length === 3) {
      return cleanedString.toUpperCase();
    }

    return null;
  }

  /**
   * Clean boolean values
   */
  private cleanBooleanValue(value: any): boolean | null {
    if (value === null || value === undefined ||
      (typeof value === 'object' && Object.keys(value).length === 0)) {
      return null;
    }

    if (typeof value === 'boolean') {
      return value;
    }

    // Handle string representations
    if (typeof value === 'string') {
      const lower = value.toLowerCase().trim();
      if (lower === 'true' || lower === '1') return true;
      if (lower === 'false' || lower === '0') return false;
    }

    // Handle numeric representations
    if (typeof value === 'number') {
      return value !== 0;
    }

    return null;
  }

  /**
   * Clean JSON values
   */
  private cleanJsonValue(value: any): any | null {
    if (value === null || value === undefined) {
      return null;
    }

    // If it's an empty object, return null
    if (typeof value === 'object' && Object.keys(value).length === 0) {
      return null;
    }

    // If it's a valid object with data, return it
    if (typeof value === 'object') {
      return value;
    }

    return null;
  }

  /**
   * Handle location/geometry data for PostGIS
   */
  private handleLocationValue(value: any): any | null {
    if (!value || (typeof value === 'object' && Object.keys(value).length === 0)) {
      return null;
    }

    try {
      // Validate GeoJSON structure
      if (value.type === 'Feature' && value.geometry) {
        const geometry = this.getGeoJSONForPostGIS(value);
        return sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geometry)}), 4326)`;
      } else if (value.type && value.coordinates) {
        // Direct geometry object
        const geometry = this.getGeoJSONForPostGIS(value);
        return sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geometry)}), 4326)`;
      }

      return null;
    } catch (error) {
      console.error('Invalid GeoJSON provided:', error);
      return null;
    }
  }


  /**
   * Validate project data before update
   * @param projectId - The project ID
   * @param updateProjectDto - The update data
   * @returns Promise<ServiceResponse>
   */
  async validateUpdateData(
    projectId: number,
    updateProjectDto: UpdateProjectDto
  ): Promise<ServiceResponse> {
    try {
      const validationErrors = [];

      // Check for duplicate project names (if updating projectName)


      // Add more validation rules as needed

      if (validationErrors.length > 0) {
        return {
          message: 'Validation failed',
          statusCode: 400,
          error: 'validation_failed',
          data: { validationErrors },
          code: 'validation_failed',
        };
      }

      return {
        message: 'Validation passed',
        statusCode: 200,
        error: null,
        data: null,
        code: 'validation_passed',
      };

    } catch (error) {
      console.error('Error validating update data:', error);
      return {
        message: 'Validation error',
        statusCode: 500,
        error: error.message || 'internal_server_error',
        data: null,
        code: 'validation_error',
      };
    }
  }

  async remove(membership: ProjectGuardResponse, userData: User) {
    try {
      const moved: { auth0Id: string }[] = [userData];
      const result = await this.drizzleService.db.transaction(async (tx) => {
        const [deleted] = await tx
          .update(project)
          .set({
            isActive: false,
            deletedAt: new Date()
          })
          .where(eq(project.id, membership.projectId))
          .returning({ uid: project.uid });
        // The guard reads this state on every request; drop it so the
        // project stops working now, not when the cached entry expires.
        // Invite links and the API key need nothing more: both check
        // deletedAt on use.
        if (deleted) await this.projectCacheService.invalidateProjectState(deleted.uid);

        // Everyone whose home project this was needs a new one, not only the
        // person deleting it. A home project someone cannot open leaves them on
        // a dashboard with nothing in it.
        const people = await tx
          .select({ id: user.id, auth0Id: user.auth0Id })
          .from(user)
          .where(or(
            eq(user.id, membership.userId),
            deleted ? eq(user.primaryProjectUid, deleted.uid) : undefined,
          ));

        const otherProjects = people.length === 0 ? [] : await tx
          .select({
            userId: projectMember.userId,
            projectUid: project.uid,
            workspaceUid: workspace.uid,
          })
          .from(project)
          .innerJoin(projectMember, eq(projectMember.projectId, project.id))
          .innerJoin(workspace, eq(workspace.id, project.workspaceId))
          .where(
            and(
              inArray(projectMember.userId, people.map(p => p.id)),
              // A removed member keeps their row, so it has to be left out here.
              isNull(projectMember.deletedAt),
              eq(projectMember.status, 'active'),
              eq(project.isActive, true),
              isNull(project.deletedAt),
              ne(project.id, membership.projectId) // Exclude the deleted project
            )
          )
          .orderBy(
            // Priority order: primary projects first, then personal, then by most recent
            desc(project.isPrimary),
            desc(project.isPersonal),
            desc(project.updatedAt)
          );

        for (const person of people) {
          const next = otherProjects.find(p => p.userId === person.id);
          // With no other project both are cleared, which leads to onboarding.
          await tx
            .update(user)
            .set({
              primaryProjectUid: next?.projectUid ?? null,
              primaryWorkspaceUid: next?.workspaceUid ?? null
            })
            .where(eq(user.id, person.id));
        }
        moved.push(...people);

        this.auditLogsService.log('project', {
          action: 'soft_delete',
          entityId: membership.projectId,
          userId: membership.userId,
          projectId: membership.projectId,
          newValues: { deletedAt: new Date(), isActive: false },
          source: 'web',
        });

        return {
          message: 'Project deleted successfully',
          statusCode: 200,
          error: null,
          data: { success: true },
          code: 'project_deleted',
        };
      });

      // After the commit: a request in between would cache the old home project.
      for (const person of moved) await this.userCacheService.invalidateUser(person);
      return result;

    } catch (error) {
      console.error('Error deleting project:', error);
      return {
        message: 'Failed to delete project',
        statusCode: 500,
        error: error.message || "internal_server_error",
        data: null,
        code: 'project_delete_failed',
      };
    }
  }








  // // async findAll(userId: number, primaryOrg: number) {
  // //   try {
  // //     const result = await this.drizzleService.db
  // //       .select({
  // //         project: {
  // //           uid: projects.uid,
  // //           slug: projects.slug,
  // //           projectName: projects.projectName,
  // //           projectType: projects.projectType,
  // //           target: projects.target,
  // //           description: projects.description,
  // //           createdAt: projects.createdAt,
  // //           updatedAt: projects.updatedAt,
  // //           location: sql`ST_AsGeoJSON(${projects.location})::json`.as('location')
  // //         },
  // //         role: projectMembers.projectRole,
  // //       })
  // //       .from(projectMembers)
  // //       .innerJoin(projects, eq(projectMembers.projectId, projects.id))
  // //       .where(and(eq(projectMembers.userId, userId), eq(projectMembers.workspaceId, primaryOrg)));

  // //     return {
  // //       message: 'User projects fetched successfully',
  // //       statusCode: 200,
  // //       error: null,
  // //       data: result.map(({ project, role }) => ({
  // //         ...project,
  // //         userRole: role,
  // //       })),
  // //       code: 'user_projects_fetched',
  // //     };
  // //   } catch (error) {
  // //     console.error('Error fetching user projects:', error);
  // //     return {
  // //       message: 'Failed to fetch user projects',
  // //       statusCode: 500,
  // //       error: error.message || "internal_server_error",
  // //       data: null,
  // //       code: 'user_projects_fetch_failed',
  // //     };
  // //   }
  // // }




























  // // async getMembers(projectId: number) {
  // //   try {
  // //     const result = await this.drizzleService.db
  // //       .select({
  // //         id: users.id,
  // //         name: users.displayName,
  // //         email: users.email,
  // //         avatar: users.image,
  // //         role: projectMembers.projectRole,
  // //         joinedAt: projectMembers.joinedAt,
  // //         invitedAt: projectMembers.invitedAt,
  // //       })
  // //       .from(projectMembers)
  // //       .innerJoin(users, eq(projectMembers.userId, users.id))
  // //       .where(eq(projectMembers.projectId, projectId));

  // //     return {
  // //       message: 'Project members fetched successfully',
  // //       statusCode: 200,
  // //       error: null,
  // //       data: result,
  // //       code: 'project_members_fetched',
  // //     };
  // //   } catch (error) {
  // //     console.error('Error fetching project members:', error);
  // //     return {
  // //       message: 'Failed to fetch project members',
  // //       statusCode: 500,
  // //       error: error.message || "internal_server_error",
  // //       data: null,
  // //       code: 'project_members_fetch_failed',
  // //     };
  // //   }
  // // }

  // // async addMember(projectId: number, addMemberDto: AddProjectMemberDto, currentUserId: number): Promise<any> {
  // //   try {
  // //     // Only owner/admin can add members
  // //     const membership = await this.getMemberRole(projectId, currentUserId);

  // //     if (!membership || !['owner', 'admin'].includes(membership.role)) {
  // //       return {
  // //         message: 'You do not have permission to add members to this project',
  // //         statusCode: 403,
  // //         error: "forbidden",
  // //         data: null,
  // //         code: 'add_member_permission_denied',
  // //       };
  // //     }

  // //     // Check if project exists
  // //     const projectQuery = await this.drizzleService.db
  // //       .select({ id: projects.id })
  // //       .from(projects)
  // //       .where(eq(projects.id, projectId));

  // //     if (projectQuery.length === 0) {
  // //       return {
  // //         message: 'Project not found',
  // //         statusCode: 404,
  // //         error: "not_found",
  // //         data: null,
  // //         code: 'project_not_found',
  // //       };
  // //     }

  // //     // Find user by email
  // //     const userQuery = await this.drizzleService.db
  // //       .select()
  // //       .from(users)
  // //       .where(eq(users.email, addMemberDto.email));

  // //     if (userQuery.length === 0) {
  // //       return {
  // //         message: 'User not found',
  // //         statusCode: 404,
  // //         error: "not_found",
  // //         data: null,
  // //         code: 'user_not_found',
  // //       };
  // //     }

  // //     const userToAdd = userQuery[0];

  // //     // Check if user is already a member
  // //     const existingMemberQuery = await this.drizzleService.db
  // //       .select()
  // //       .from(projectMembers)
  // //       .where(
  // //         and(
  // //           eq(projectMembers.projectId, projectId),
  // //           eq(projectMembers.userId, userToAdd.id)
  // //         )
  // //       );

  // //     if (existingMemberQuery.length > 0) {
  // //       return {
  // //         message: 'User is already a member of this project',
  // //         statusCode: 409,
  // //         error: "conflict",
  // //         data: null,
  // //         code: 'user_already_member',
  // //       };
  // //     }

  // //     // Add member
  // //     const [result] = await this.drizzleService.db
  // //       .insert(projectMembers)
  // //       .values({
  // //         projectId: projectId,
  // //         workspaceId: 1,
  // //         uid: uuidv4(),
  // //         userId: userToAdd.id,
  // //         projectRole: addMemberDto.role as 'owner' | 'admin' | 'contributor' | 'observer',
  // //         joinedAt: new Date(),
  // //       })
  // //       .returning();

  // //     return {
  // //       message: 'Member added successfully',
  // //       statusCode: 201,
  // //       error: null,
  // //       data: {
  // //         ...userToAdd,
  // //         role: result.projectRole,
  // //         joinedAt: result.joinedAt,
  // //       },
  // //       code: 'member_added',
  // //     };
  // //   } catch (error) {
  // //     console.error('Error adding member:', error);
  // //     return {
  // //       message: 'Failed to add member',
  // //       statusCode: 500,
  // //       error: error.message || "internal_server_error",
  // //       data: null,
  // //       code: 'add_member_failed',
  // //     };
  // //   }
  // // }







  // // async getMemberRole(projectId: number, userId: number): Promise<{ role: string } | null> {
  // //   try {
  // //     // const membershipQuery = await this.drizzleService.db
  // //     //   .select({ role: projectMembers.role })
  // //     //   .from(projectMembers)
  // //     //   .where(
  // //     //     and(
  // //     //       eq(projectMembers.projectId, projectId),
  // //     //       eq(projectMembers.userId, userId)
  // //     //     )
  // //     //   )
  // //     //   .limit(1);

  // //     // return membershipQuery.length > 0 ? membershipQuery[0] : null;
  // //     return null
  // //   } catch (error) {
  // //     console.error('Error fetching member role:', error);
  // //     return null;
  // //   }
  // // }









  // // // Get project invites (pending invitations)
  // // async getProjectInvites(projectId: number, currentUserId: number) {
  // //   try {
  // //     // Only owner/admin can view invites
  // //     const membership = await this.getMemberRole(projectId, currentUserId);

  // //     if (!membership || !['owner', 'admin'].includes(membership.role)) {
  // //       return {
  // //         message: 'You do not have permission to view invitations',
  // //         statusCode: 403,
  // //         error: "forbidden",
  // //         data: null,
  // //         code: 'view_invites_permission_denied',
  // //       };
  // //     }

  // //     const invites = await this.drizzleService.db
  // //       .select({
  // //         id: projectInvites.id,
  // //         email: projectInvites.email,
  // //         role: projectInvites.projectRole,
  // //         message: projectInvites.message,
  // //         status: projectInvites.status,
  // //         expiresAt: projectInvites.expiresAt,
  // //         createdAt: projectInvites.createdAt,
  // //         inviterName: users.displayName,
  // //       })
  // //       .from(projectInvites)
  // //       .innerJoin(users, eq(projectInvites.invitedById, users.id))
  // //       .where(eq(projectInvites.projectId, projectId));

  // //     return {
  // //       message: 'Project invitations fetched successfully',
  // //       statusCode: 200,
  // //       error: null,
  // //       data: invites,
  // //       code: 'project_invites_fetched',
  // //     };
  // //   } catch (error) {
  // //     console.error('Error fetching project invites:', error);
  // //     return {
  // //       message: 'Failed to fetch project invitations',
  // //       statusCode: 500,
  // //       error: error.message || "internal_server_error",
  // //       data: null,
  // //       code: 'project_invites_fetch_failed',
  // //     };
  // //   }
  // // }






  // // /**
  // //  * Calculate summary statistics for members and invitations
  // //  */
  // // private calculateSummary(
  // //   members: ProjectMemberResponse[],
  // //   invitations: ProjectInviteResponse[]
  // // ) {
  // //   const now = new Date();

  // //   // Count invitations by status
  // //   const pendingInvitations = invitations.filter(inv => inv.status === 'pending').length;
  // //   const acceptedInvitations = invitations.filter(inv => inv.status === 'accepted').length;
  // //   const expiredInvitations = invitations.filter(inv =>
  // //     inv.status === 'pending' && inv.expiresAt < now
  // //   ).length;

  // //   // Count members by role
  // //   const roleDistribution: Record<string, number> = {};
  // //   members.forEach(member => {
  // //     roleDistribution[member.role] = (roleDistribution[member.role] || 0) + 1;
  // //   });

  // //   return {
  // //     totalMembers: members.length,
  // //     totalPendingInvitations: pendingInvitations,
  // //     totalAcceptedInvitations: acceptedInvitations,
  // //     totalExpiredInvitations: expiredInvitations,
  // //     roleDistribution
  // //   };
  // // }

  async getProjectImages(projectId: number): Promise<ServiceResponse> {
    try {
      const images = await this.drizzleService.db
        .select({
          uid: image.uid,
          filename: image.filename,
          originalName: image.originalName,
          mimeType: image.mimeType,
          type: image.type,
          isPrimary: image.isPrimary,
          createdAt: image.createdAt,
        })
        .from(image)
        .where(
          and(
            eq(image.entityType, 'project'),
            eq(image.entityId, projectId),
            isNull(image.deletedAt),
          )
        )
        .orderBy(desc(image.createdAt));

      return {
        message: 'Project images fetched successfully',
        statusCode: 200,
        error: null,
        data: images,
        code: 'project_images_fetched',
      };
    } catch (error) {
      console.error('Error fetching project images:', error);
      return {
        message: 'Failed to fetch project images',
        statusCode: 500,
        error: error.message || 'internal_server_error',
        data: null,
        code: 'project_images_fetch_failed',
      };
    }
  }

  async addProjectImage(
    projectId: number,
    imageData: { filename: string; originalName?: string; mimeType?: string },
    userId: number,
  ): Promise<ServiceResponse> {
    try {
      const [inserted] = await this.drizzleService.db
        .insert(image)
        .values({
          uid: generateUid('img'),
          type: 'overview',
          entityId: projectId,
          entityType: 'project',
          deviceType: 'web',
          filename: imageData.filename,
          originalName: imageData.originalName || null,
          mimeType: imageData.mimeType || null,
          uploadedById: userId,
        })
        .returning();

      await this.dropPublicPageCache(projectId);

      return {
        message: 'Project image added successfully',
        statusCode: 201,
        error: null,
        data: inserted,
        code: 'project_image_added',
      };
    } catch (error) {
      console.error('Error adding project image:', error);
      return {
        message: 'Failed to add project image',
        statusCode: 500,
        error: error.message || 'internal_server_error',
        data: null,
        code: 'project_image_add_failed',
      };
    }
  }

  async deleteProjectImage(
    projectId: number,
    imageUid: string,
    userId: number,
  ): Promise<ServiceResponse> {
    try {
      const [existing] = await this.drizzleService.db
        .select({ id: image.id, entityId: image.entityId })
        .from(image)
        .where(
          and(
            eq(image.uid, imageUid),
            eq(image.entityType, 'project'),
            isNull(image.deletedAt),
          )
        );

      if (!existing || existing.entityId !== projectId) {
        return {
          message: 'Image not found',
          statusCode: 404,
          error: 'not_found',
          data: null,
          code: 'project_image_not_found',
        };
      }

      await this.drizzleService.db
        .update(image)
        .set({ deletedAt: new Date() })
        .where(eq(image.uid, imageUid));

      this.auditLogsService.log('image', {
        action: 'delete',
        entityId: existing.id,
        entityUid: imageUid,
        userId,
        projectId,
        oldValues: { imageUid, entityId: existing.entityId },
        source: 'web',
      });

      await this.dropPublicPageCache(projectId);

      return {
        message: 'Project image deleted successfully',
        statusCode: 200,
        error: null,
        data: null,
        code: 'project_image_deleted',
      };
    } catch (error) {
      console.error('Error deleting project image:', error);
      return {
        message: 'Failed to delete project image',
        statusCode: 500,
        error: error.message || 'internal_server_error',
        data: null,
        code: 'project_image_delete_failed',
      };
    }
  }
}
