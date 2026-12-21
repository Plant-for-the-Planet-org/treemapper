import { Injectable, Logger, CanActivate, ExecutionContext, ForbiddenException, BadRequestException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ProjectsService } from '../projects.service';
import { ProjectCacheService } from 'src/cache/project-cache.service';
import { PROJECT_PERMISSIONS_KEY } from '../decorators/project-permissions.decorator';
import { WORKSPACE_ADMIN_EDIT_KEY } from '../decorators/workspace-admin-edit.decorator';

const PROJECT_PARAM_ALIASES = ['id', 'projectId', 'projectUid', 'uid'] as const;

// A suspended or disabled project is read-only for its members. Requests are
// judged by method: a POST that only reads (an export, say) is refused too,
// which is the safe side for a project someone chose to suspend.
const LOCKED_STATUSES = new Set(['suspended', 'disabled']);
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Resolve the project identifier from the request. Route params take priority,
// then the body, then the query. This lets routes that carry the project id in
// the body (e.g. POST /mobile/site) pass the guard without a :id path param.
function resolveProjectUid(...sources: Array<Record<string, any> | undefined>): string | undefined {
  for (const source of sources) {
    if (!source) continue;
    for (const key of PROJECT_PARAM_ALIASES) {
      if (source[key]) return source[key];
    }
  }
  return undefined;
}

@Injectable()
export class ProjectPermissionsGuard implements CanActivate {
  private readonly logger = new Logger(ProjectPermissionsGuard.name);

  constructor(
    private reflector: Reflector,
    private projectsService: ProjectsService,
    private projectCacheService: ProjectCacheService,
  ) { }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const roles = this.reflector.get<string[]>('projectRoles', context.getHandler());
    const requiredPerms = this.reflector.get<string[]>(PROJECT_PERMISSIONS_KEY, context.getHandler());
    if (!roles && !requiredPerms) {
      return true;
    }
    const request = context.switchToHttp().getRequest();
    const userId = request.user?.id;
    this.logger.debug(`[ProjectGuard] ${request.method} ${request.url} userId=${userId} roles=${JSON.stringify(roles)} perms=${JSON.stringify(requiredPerms)}`);
    if (!userId) {
      this.logger.warn(`[ProjectGuard] DENY: no userId (unauthenticated)`);
      throw new UnauthorizedException('Authentication required');
    }
    const projectUid = resolveProjectUid(request.params, request.body, request.query);
    if (!projectUid) {
      this.logger.warn(`[ProjectGuard] DENY: project identifier missing from ${request.method} ${request.url} (param keys: ${Object.keys(request.params ?? {}).join(',') || 'none'})`);
      throw new BadRequestException('Project identifier missing from request');
    }
    // Deleted and suspended projects. Checked before membership because the
    // membership entry is cached for 50 minutes and knows nothing of either.
    const state = await this.projectsService.getProjectAccessState(projectUid);
    if (!state || state.deleted) {
      this.logger.warn(`[ProjectGuard] DENY: project ${projectUid} missing or deleted`);
      throw new ForbiddenException('You do not have access to this project');
    }
    const isRealSuperAdmin = request.user?.type === 'superadmin' && request.user?.impersonated !== true;
    if (
      LOCKED_STATUSES.has(state.status) &&
      !READ_METHODS.has(String(request.method).toUpperCase()) &&
      !isRealSuperAdmin
    ) {
      this.logger.warn(`[ProjectGuard] DENY: project ${projectUid} is ${state.status} (read-only)`);
      throw new ForbiddenException({
        message: 'This project is suspended. You can view its data, but not change it.',
        code: 'project_read_only',
      });
    }

    let membership = await this.projectCacheService.getUserProject(projectUid, userId);
    let source = membership ? 'cache' : 'none';
    if (!membership) {
      membership = await this.projectsService.getMemberRoleFromUid(projectUid, userId);
      if (membership) source = 'db';
    }
    if (!membership) {
      const wsInfo = await this.projectsService.getWorkspaceAdminRoleForProject(projectUid, userId);
      if (!wsInfo) {
        this.logger.warn(`[ProjectGuard] DENY: no membership for projectUid=${projectUid} userId=${userId}`);
        throw new ForbiddenException('You do not have access to this project');
      }
      membership = {
        projectId: wsInfo.projectId,
        role: 'admin',
        userId,
        projectName: '',
        siteAccess: 'all',
        restrictedSites: null,
        extraPermissions: [],
        // Not a real project_member row. Most routes treat this as a normal
        // admin; a route that needs membership of the project itself checks it.
        viaWorkspaceAdmin: true,
      };
      source = 'workspaceAdmin';
    }
    this.logger.debug(`[ProjectGuard] membership source=${source} projectId=${membership.projectId} role=${membership.role} extraPerms=${JSON.stringify(membership.extraPermissions ?? [])}`);
    let hasRole = roles ? roles.includes(membership.role) : false;
    const extraPermissions = membership.extraPermissions ?? [];
    const hasPerm = requiredPerms
      ? requiredPerms.some(p => extraPermissions.includes(p))
      : false;
    // Routes marked @AllowWorkspaceAdminEdit(): a workspace owner/admin whose
    // project row holds a lower role acts as a project admin here, the same
    // as one with no project row at all. Checked even when the lower role
    // already passes (tree edit admits contributors), because the service
    // gives an admin more than a contributor: any tree, not only their own.
    if (
      !['owner', 'admin'].includes(membership.role) && !membership.viaWorkspaceAdmin &&
      roles?.includes('admin') &&
      this.reflector.get<boolean>(WORKSPACE_ADMIN_EDIT_KEY, context.getHandler())
    ) {
      const wsInfo = await this.projectsService.getWorkspaceAdminRoleForProject(projectUid, userId);
      if (wsInfo) {
        membership = {
          ...membership,
          projectId: wsInfo.projectId,
          role: 'admin',
          siteAccess: 'all',
          restrictedSites: null,
          viaWorkspaceAdmin: true,
        };
        source = 'workspaceAdminEdit';
        hasRole = true;
      }
    }
    if (!hasRole && !hasPerm) {
      this.logger.warn(`[ProjectGuard] DENY: role=${membership.role} not in ${JSON.stringify(roles)} and no matching perm`);
      throw new ForbiddenException(`You need one of these roles: ${(roles ?? []).join(', ')} or a matching extra permission to access this resource`);
    }
    request.membership = membership;
    this.logger.debug(`[ProjectGuard] ALLOW projectId=${membership.projectId} role=${membership.role}`);
    return true;
  }
}