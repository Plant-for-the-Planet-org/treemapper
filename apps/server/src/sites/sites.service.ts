import { Injectable, HttpException, NotFoundException, ForbiddenException, BadRequestException, ConflictException } from '@nestjs/common';
import { eq, and, desc, count, sql, inArray, isNull } from 'drizzle-orm';
import { site, project, user, projectMember } from '../database/schema'; // Adjust import path as needed
import { CreateSiteDto, UpdateSiteDto, UpdateSiteImagesDto } from './dto/site.dto';
import { generateUid } from 'src/util/uidGenerator';
import { DrizzleService } from '../database/drizzle.service';
import { ProjectGuardResponse, ProjectsService } from 'src/projects/projects.service';
import { AuditService } from '../audit/audit.service';
import { siteRequiresApproval, publishedSiteFilter } from '../approval-board/approval.util';
import { ProjectCacheService } from '../cache/project-cache.service';
import { SiteAccessMembership, hasFullSiteAccess, siteReadFilter } from '../common/site-access';
import { TtcSyncService } from './ttc-sync.service';
import {
  SITE_GRID_DEFAULT_CELL_SIZE,
  SITE_GRID_MAX_CELLS,
  withoutGrid,
  SITE_GRID_VERSION,
  SiteGridConfig,
  buildMask,
  gridStep,
  parseSiteGrid,
} from './site-grid';

export interface SiteMemberResponse {
  id: number;
  uid: string;
  name: string;
  email: string;
  avatar: string;
  role: string;
  hasAccess: boolean;
}

export interface GrantAccessDto {
  memberUid: string;
}

export interface RevokeAccessDto {
  memberUid: string;
}


@Injectable()
export class SiteService {
  constructor(
    private drizzleService: DrizzleService,
    private readonly auditService: AuditService,
    private readonly ttcSyncService: TtcSyncService,
    private readonly projectsService: ProjectsService,
    private readonly projectCacheService: ProjectCacheService,
  ) { }

  // The guard caches each membership (with its site limits) for ~50 minutes,
  // so a grant or revoke must drop that entry or it changes nothing until then.
  private async invalidateMemberSiteCache(projectId: number, userId: number): Promise<void> {
    const [row] = await this.drizzleService.db
      .select({ uid: project.uid })
      .from(project)
      .where(eq(project.id, projectId))
      .limit(1);
    if (row) await this.projectCacheService.invalidateUserProject(row.uid, userId);
  }

  /**
   * TTC sync is only allowed for projects in the Plant-for-the-Planet platform
   * workspace (see isPlatformWorkspace). This enforces server-side the same
   * restriction the web dashboard applies in the UI, so the rule holds for any
   * caller (direct API, future clients) and not just the dashboard.
   */
  private async isTtcSyncAllowed(projectId: number): Promise<boolean> {
    return (
      this.ttcSyncService.isConfigured() &&
      (await this.projectsService.isPlatformProject(projectId))
    );
  }

  /**
   * Best-effort sync of a freshly created/updated site to the TTC backend.
   * Never throws: a TTC failure must not roll back the TreeMapper write.
   * On success stores the returned remote id; on failure records the state so
   * the web "Sync to TTC" action can retry later.
   */
  private async syncSiteToTtcBackend(
    newSiteId: number,
    projectUid: string | undefined,
    authorization: string | undefined,
    payload: { name: string; geometry: any; status?: string | null },
    onBehalfEmail?: string,
  ): Promise<{ remoteId: string | null; remoteSyncStatus: string | null }> {
    // On-behalf mode (workspace owner/admin impersonating a member) uses the
    // shared API key instead of the caller's bearer token.
    const onBehalf = Boolean(onBehalfEmail);
    const authReady = onBehalf
      ? this.ttcSyncService.isOnBehalfConfigured()
      : Boolean(authorization) && this.ttcSyncService.isConfigured();
    if (!projectUid || !authReady) {
      return { remoteId: null, remoteSyncStatus: null };
    }
    try {
      const remoteId = onBehalf
        ? await this.ttcSyncService.createSiteOnBehalf(
            projectUid,
            onBehalfEmail!,
            payload,
          )
        : await this.ttcSyncService.createSite(
            projectUid,
            authorization!,
            payload,
          );
      await this.drizzleService.db
        .update(site)
        .set({ remoteId, remoteSyncStatus: 'synced' })
        .where(eq(site.id, newSiteId));
      return { remoteId, remoteSyncStatus: 'synced' };
    } catch (error) {
      console.error('TTC site create sync failed:', error?.message || error);
      await this.drizzleService.db
        .update(site)
        .set({ remoteSyncStatus: 'failed' })
        .where(eq(site.id, newSiteId));
      return { remoteId: null, remoteSyncStatus: 'failed' };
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

  private stripCoordinatesTo2D(coords: any[]): any[] {
    if (!Array.isArray(coords)) return coords;
    if (typeof coords[0] === 'number') return coords.slice(0, 2);
    return coords.map((c: any) => this.stripCoordinatesTo2D(c));
  }

  private strip2DGeometry(geometry: any): any {
    if (!geometry || !geometry.coordinates) return geometry;
    return { ...geometry, coordinates: this.stripCoordinatesTo2D(geometry.coordinates) };
  }



  async createSite(
    membership: ProjectGuardResponse,
    createSiteDto: CreateSiteDto,
    authorization?: string,
    onBehalfEmail?: string,
  ): Promise<any> {
    try {
      let locationValue: any = null;
      if (createSiteDto.location) {
        try {
          const rawGeometry = this.getGeoJSONForPostGIS(createSiteDto.location);
          const geometry = this.strip2DGeometry(rawGeometry);
          locationValue = sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geometry)}), 4326)`;
        } catch (error) {
          return {
            message: 'Invalid GeoJSON provided',
            statusCode: 400,
            error: "invalid_geojson",
            data: null,
            code: 'invalid_project_geojson',
          };
        }
      }
      const [projectData] = await this.drizzleService.db
        .select({
          uid: project.uid,
          approvalBoardEnabled: project.approvalBoardEnabled,
          approvalSettings: project.approvalSettings,
        })
        .from(project)
        .where(eq(project.id, membership.projectId))
        .limit(1);

      const uid = createSiteDto.clientId ?? generateUid('site');
      // A member limited to chosen sites also gets the one they made. Otherwise
      // it vanishes from their phone, and what they recorded in it is refused.
      const joinsOwnSite = membership.siteAccess === 'limited_access' && !hasFullSiteAccess(membership);
      const newSite = await this.drizzleService.db.transaction(async (tx) => {
        const [created] = await tx
          .insert(site)
          .values({
            uid,
            projectId: membership.projectId,
            createdById: membership.userId,
            name: createSiteDto.name,
            description: createSiteDto.description,
            location: locationValue,
            originalGeometry: createSiteDto.location,
            status: createSiteDto.status || 'barren',
            metadata: withoutGrid(createSiteDto.metadata),
            ...(siteRequiresApproval(projectData) && {
              reviewStatus: 'pending' as const,
            }),
          })
          .onConflictDoNothing({ target: site.uid })
          .returning();
        if (created && joinsOwnSite) {
          await tx
            .update(projectMember)
            .set({ restrictedSites: sql`array_append(coalesce(${projectMember.restrictedSites}, '{}'), ${uid})` })
            .where(
              and(
                eq(projectMember.projectId, membership.projectId),
                eq(projectMember.userId, membership.userId),
                eq(projectMember.siteAccess, 'limited_access'),
                isNull(projectMember.deletedAt),
              ),
            );
        }
        return created;
      });

      if (!newSite) {
        // The phone sent this site before and never got the answer.
        const [saved] = await this.drizzleService.db
          .select()
          .from(site)
          .where(and(eq(site.uid, uid), eq(site.projectId, membership.projectId)))
          .limit(1);
        if (saved) return saved;
        throw new ConflictException({ message: 'This site id is already in use.', code: 'site_id_taken' });
      }
      if (joinsOwnSite) await this.invalidateMemberSiteCache(membership.projectId, membership.userId);

      this.auditService.log('site', {
        action: 'create',
        entityId: newSite.id,
        entityUid: newSite.uid,
        userId: membership.userId,
        projectId: membership.projectId,
        newValues: {
          name: newSite.name,
          description: newSite.description,
          status: newSite.status,
          reviewStatus: (newSite as any).reviewStatus,
        },
        source: 'web',
      });

      // Best-effort: mirror the new site onto the TTC backend, but only for
      // projects in the platform workspace, and only once it is published. A
      // site waiting for approval used to reach TTC (and so the public
      // platform) before anyone reviewed it; after approval the web
      // "Sync to Platform" action pushes it.
      const awaitingReview = Boolean((newSite as any).reviewStatus) && (newSite as any).reviewStatus !== 'approved';
      const ttcResult = !awaitingReview && (await this.isTtcSyncAllowed(membership.projectId))
        ? await this.syncSiteToTtcBackend(
            newSite.id,
            projectData?.uid,
            authorization,
            {
              name: newSite.name,
              geometry: newSite.originalGeometry,
              status: newSite.status,
            },
            onBehalfEmail,
          )
        : { remoteId: null, remoteSyncStatus: null };

      return { ...newSite, ...ttcResult }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      console.error('createSite error:', error);
      return {
        message: 'Failed to create site',
        statusCode: 500,
        error: 'create_site_failed',
        data: null,
        code: 'create_site_failed',
      };
    }
  }


  async getAllSitesByProject(membership: ProjectGuardResponse) {
    // Admin/Owner roles have full access - return all sites
    if (membership.role === 'admin' || membership.role === 'owner') {
      const siteData = await this.drizzleService.db
        .select({
          id: site.id,
          uid: site.uid,
          name: site.name,
          description: site.description,
          status: site.status,
          originalGeometry: site.originalGeometry,
          remoteId: site.remoteId,
          remoteSyncStatus: site.remoteSyncStatus,
          metadata: site.metadata,
          createdAt: site.createdAt,
          updatedAt: site.updatedAt,
          createdBy: {
            uid: user.uid,
            name: user.displayName,
            email: user.email,
          }
        })
        .from(site)
        .where(eq(site.projectId, membership.projectId))
        .leftJoin(user, eq(site.createdById, user.id));

      const sitesWithMembers = await this.addMemberInfoToSites(siteData);
      return sitesWithMembers;
    }

    // Handle site access restrictions for non-admin users. Emails are for owners
    // and admins only, as in the intervention list and the Team page.
    switch (membership.siteAccess) {
      case 'deny_all':
        return [];

      case 'all_sites':
      case 'read_only':
        // Return all sites for the project
        const allSitesData = await this.drizzleService.db
          .select({
            id: site.id,
            uid: site.uid,
            name: site.name,
            description: site.description,
            status: site.status,
            originalGeometry: site.originalGeometry,
            metadata: site.metadata,
            createdAt: site.createdAt,
            updatedAt: site.updatedAt,
            createdBy: {
              uid: user.uid,
              name: user.displayName,
            }
          })
          .from(site)
          .where(eq(site.projectId, membership.projectId))
          .leftJoin(project, eq(site.projectId, project.id))
          .leftJoin(user, eq(site.createdById, user.id));
        // Add member information to each site
        const allSitesWithMembers = await this.addMemberInfoToSites(allSitesData);
        return allSitesWithMembers;

      case 'limited_access':
        // Return only sites that are IN the restrictedSites array
        if (!membership.restrictedSites || membership.restrictedSites.length === 0) {
          return [];
        }

        const limitedSitesData = await this.drizzleService.db
          .select({
            id: site.id,
            uid: site.uid,
            name: site.name,
            description: site.description,
            status: site.status,
            originalGeometry: site.originalGeometry,
            metadata: site.metadata,
            createdAt: site.createdAt,
            updatedAt: site.updatedAt,
            createdBy: {
              uid: user.uid,
              name: user.displayName,
            }
          })
          .from(site)
          .where(
            and(
              eq(site.projectId, membership.projectId),
              inArray(site.uid, membership.restrictedSites)
            )
          )
          .leftJoin(project, eq(site.projectId, project.id))
          .leftJoin(user, eq(site.createdById, user.id));
        // Add member information to each site
        const limitedSitesWithMembers = await this.addMemberInfoToSites(limitedSitesData);
        return limitedSitesWithMembers;

      default:
        // Fallback for any unexpected siteAccess values
        return [];
    }
  }

  // Returns site boundaries as a GeoJSON FeatureCollection for the map.
  // Unlike getAllSitesByProject (which returns raw originalGeometry jsonb),
  // this reads the real PostGIS location column and emits clean GeoJSON,
  // mirroring the intervention map endpoint.
  async getProjectSitesMap(projectId: number, siteScope?: SiteAccessMembership): Promise<any> {
    if (!projectId || projectId <= 0) {
      throw new BadRequestException('Invalid project ID provided');
    }

    const rows = await this.drizzleService.db
      .select({
        id: site.id,
        uid: site.uid,
        name: site.name,
        status: site.status,
        area: site.area,
        location: sql<GeoJSON.Polygon | GeoJSON.MultiPolygon>`ST_AsGeoJSON(${site.location})::json`,
        centroid: sql<GeoJSON.Point>`ST_AsGeoJSON(ST_Centroid(${site.location}))::json`,
        grid: sql<unknown>`${site.metadata} -> 'grid'`,
      })
      .from(site)
      .where(
        and(
          eq(site.projectId, projectId),
          sql`${site.deletedAt} IS NULL`,
          // Only show approved (or never-gated) sites on the map
          publishedSiteFilter(),
          // ...that the caller may see
          siteScope ? siteReadFilter(siteScope) : undefined,
          sql`${site.location} IS NOT NULL`,
          sql`ST_IsValid(${site.location}) = true`,
          sql`ST_X(ST_Centroid(${site.location})) BETWEEN -180 AND 180`,
          sql`ST_Y(ST_Centroid(${site.location})) BETWEEN -90 AND 90`,
        ),
      );

    const features = rows
      .filter((row) => row.location && typeof row.location === 'object')
      .map((row) => ({
        type: 'Feature' as const,
        id: row.id,
        properties: {
          id: row.id,
          uid: row.uid,
          name: row.name,
          status: row.status,
          area: row.area ? Number(row.area) : null,
          centroid: row.centroid,
          // Only a grid that is on; see site-grid.ts.
          grid: (() => { const g = parseSiteGrid(row.grid); return g?.enabled ? g : null; })(),
        },
        geometry: row.location,
      }));

    return {
      success: true,
      data: {
        type: 'FeatureCollection',
        features,
        totalSites: features.length,
      },
    };
  }

  // Helper method to add member information to sites
  private async addMemberInfoToSites(sites: any[]) {
    const sitesWithMembers = await Promise.all(
      sites.map(async (siteData) => {
        const members = await this.getSiteMembersInfo(siteData.uid);
        return {
          ...siteData,
          members: {
            totalCount: members.totalCount,
            avatars: members.avatars.slice(0, 5), // Limit to 5 avatars
            hasMore: members.totalCount > 5
          }
        };
      })
    );

    return sitesWithMembers;
  }

  // Helper method to get site member information
  private async getSiteMembersInfo(siteUid: string) {
    const allMembers = await this.drizzleService.db
      .select({
        uid: user.uid,
        displayName: user.displayName,
        image: user.image,
        siteAccess: projectMember.siteAccess,
        restrictedSites: projectMember.restrictedSites,
        role: projectMember.projectRole
      })
      .from(projectMember)
      .innerJoin(user, eq(projectMember.userId, user.id))
      .innerJoin(site, eq(projectMember.projectId, site.projectId))
      .where(and(eq(site.uid, siteUid), isNull(projectMember.deletedAt)))

    // Filter members who have access to this specific site
    const membersWithAccess = allMembers.filter(member => {
      // Admin and owner roles have access to all sites
      if (member.role === 'admin' || member.role === 'owner') {
        return true;
      }

      // Check site access permissions
      switch (member.siteAccess) {
        case 'all_sites':
        case 'read_only':
          return true;
        case 'limited_access':
          return member.restrictedSites?.includes(siteUid) || false;
        case 'deny_all':
        default:
          return false;
      }
    });
    return {
      totalCount: membersWithAccess.length,
      avatars: membersWithAccess.map(member => ({
        uid: member.uid,
        displayName: member.displayName,
        image: member.image,
        role: member.role
      }))
    };
  }

  async getSiteMembers(siteUid: string, projectId: number): Promise<SiteMemberResponse[]> {
    const siteData = await this.drizzleService.db
      .select({
        id: site.id,
        projectId: site.projectId,
      })
      .from(site)
      .where(and(eq(site.uid, siteUid), eq(site.projectId, projectId), isNull(site.deletedAt)))
      .limit(1);

    if (siteData.length === 0) {
      throw new NotFoundException('Site not found');
    }

    // Get all project members with user details
    const members = await this.drizzleService.db
      .select({
        id: projectMember.id,
        uid: user.uid,
        name: user.displayName,
        email: user.email,
        avatar: user.image,
        role: projectMember.projectRole,
        siteAccess: projectMember.siteAccess,
        restrictedSites: projectMember.restrictedSites,
      })
      .from(projectMember)
      .innerJoin(user, eq(projectMember.userId, user.id))
      .where(and(eq(projectMember.projectId, projectId), isNull(projectMember.deletedAt)));

    return members.map(member => ({
      id: member.id,
      uid: member.uid,
      name: member.name,
      email: member.email,
      avatar: member.avatar || '',
      role: member.role,
      hasAccess: this.calculateSiteAccess(member.role, member.siteAccess, member.restrictedSites, siteUid)
    }));
  }

  private calculateSiteAccess(
    role: string,
    siteAccess: string,
    restrictedSites: string[] | null,
    siteUid: string
  ): boolean {
    // Admin and owner roles always have access
    if (role === 'admin' || role === 'owner') {
      return true;
    }

    // Check site access permissions
    switch (siteAccess) {
      case 'all_sites':
      case 'read_only':
        return true;
      case 'limited_access':
        return restrictedSites?.includes(siteUid) || false;
      case 'deny_all':
      default:
        return false;
    }
  }



  async grantSiteAccess(projectId: number, siteUid: string, dto: GrantAccessDto): Promise<{ message: string }> {
    const siteData = await this.drizzleService.db
      .select({
        id: site.id,
        projectId: site.projectId,
      })
      .from(site)
      .where(and(eq(site.uid, siteUid), eq(site.projectId, projectId)))
      .limit(1);

    if (siteData.length === 0) {
      throw new NotFoundException('Site not found');
    }

    const member = await this.drizzleService.db
      .select({
        id: projectMember.id,
        userId: projectMember.userId,
        projectRole: projectMember.projectRole,
        siteAccess: projectMember.siteAccess,
        restrictedSites: projectMember.restrictedSites,
      })
      .from(projectMember)
      .innerJoin(user, eq(projectMember.userId, user.id))
      .where(
        and(
          eq(projectMember.projectId, siteData[0].projectId),
          eq(user.uid, dto.memberUid),
          isNull(projectMember.deletedAt)
        )
      )
      .limit(1);

    if (member.length === 0) {
      throw new NotFoundException('Project member not found');
    }

    const memberData = member[0];

    if (memberData.projectRole === 'admin' || memberData.projectRole === 'owner') {
      throw new BadRequestException('Admins and owners have default access to all sites');
    }

    const currentAccess = this.calculateSiteAccess(
      memberData.projectRole,
      memberData.siteAccess,
      memberData.restrictedSites,
      siteUid
    );

    if (currentAccess) {
      throw new BadRequestException('Member already has access to this site');
    }

    const currentRestrictedSites = memberData.restrictedSites || [];
    const updatedRestrictedSites = [...currentRestrictedSites, siteUid];

    await this.drizzleService.db
      .update(projectMember)
      .set({
        siteAccess: 'limited_access',
        restrictedSites: updatedRestrictedSites,
        updatedAt: new Date(),
      })
      .where(eq(projectMember.id, memberData.id));

    this.auditService.log('project_member', {
      action: 'permission_change',
      entityId: memberData.id,
      projectId: siteData[0].projectId,
      newValues: { siteAccess: 'limited_access', siteUid, grantedTo: dto.memberUid },
      source: 'web',
    });
    await this.invalidateMemberSiteCache(siteData[0].projectId, memberData.userId);

    return { message: 'Site access granted successfully' };
  }

  async revokeSiteAccess(projectId: number, siteUid: string, dto: RevokeAccessDto): Promise<{ message: string }> {
    // Verify site exists in this project
    const siteData = await this.drizzleService.db
      .select({
        id: site.id,
        projectId: site.projectId,
      })
      .from(site)
      .where(and(eq(site.uid, siteUid), eq(site.projectId, projectId)))
      .limit(1);

    if (siteData.length === 0) {
      throw new NotFoundException('Site not found');
    }

    const member = await this.drizzleService.db
      .select({
        id: projectMember.id,
        userId: projectMember.userId,
        projectRole: projectMember.projectRole,
        siteAccess: projectMember.siteAccess,
        restrictedSites: projectMember.restrictedSites,
      })
      .from(projectMember)
      .innerJoin(user, eq(projectMember.userId, user.id))
      .where(
        and(
          eq(projectMember.projectId, siteData[0].projectId),
          eq(user.uid, dto.memberUid),
          isNull(projectMember.deletedAt)
        )
      )
      .limit(1);

    if (member.length === 0) {
      throw new NotFoundException('Project member not found');
    }

    const memberData = member[0];

    if (memberData.projectRole === 'admin' || memberData.projectRole === 'owner') {
      throw new BadRequestException('Cannot revoke access from admins and owners');
    }

    const currentAccess = this.calculateSiteAccess(
      memberData.projectRole,
      memberData.siteAccess,
      memberData.restrictedSites,
      siteUid
    );

    if (!currentAccess) {
      throw new BadRequestException('Member does not have access to this site');
    }

    // read_only means "see every site, change none". There is no way to say
    // "see every site but one", so refuse rather than guess.
    if (memberData.siteAccess === 'read_only') {
      throw new BadRequestException(
        'This member can view all sites. Switch them to chosen sites first, then remove this one.',
      );
    }

    // From all_sites, removing one site means "every other site". It used to
    // filter an empty list and leave the member with no site at all.
    const currentRestrictedSites =
      memberData.siteAccess === 'all_sites'
        ? (
            await this.drizzleService.db
              .select({ uid: site.uid })
              .from(site)
              .where(and(eq(site.projectId, siteData[0].projectId), isNull(site.deletedAt)))
          ).map((row) => row.uid)
        : memberData.restrictedSites || [];
    const updatedRestrictedSites = currentRestrictedSites.filter(uid => uid !== siteUid);

    const newSiteAccess = updatedRestrictedSites.length > 0 ? 'limited_access' : 'deny_all';
    await this.drizzleService.db
      .update(projectMember)
      .set({
        siteAccess: newSiteAccess,
        restrictedSites: updatedRestrictedSites,
        updatedAt: new Date(),
      })
      .where(eq(projectMember.id, memberData.id));

    this.auditService.log('project_member', {
      action: 'permission_change',
      entityId: memberData.id,
      projectId: siteData[0].projectId,
      newValues: { siteAccess: newSiteAccess, siteUid, revokedFrom: dto.memberUid },
      source: 'web',
    });
    await this.invalidateMemberSiteCache(siteData[0].projectId, memberData.userId);

    return { message: 'Site access revoked successfully' };
  }




  // async getSiteByUid(projectId: number, siteUid: string) {
  //   const siteData = await this.drizzleService.db
  //     .select({
  //       uid: site.uid,
  //       name: site.name,
  //       description: site.description,
  //       status: site.status,
  //       originalGeometry: site.originalGeometry,
  //       metadata: site.metadata,
  //       createdAt: site.createdAt,
  //       updatedAt: site.updatedAt,
  //       project: {
  //         uid: project.uid,
  //         projectName: project.projectName,
  //         slug: project.slug,
  //       },
  //       createdBy: {
  //         uid: user.uid,
  //         name: user.displayName,
  //         email: user.email,
  //       }
  //     })
  //     .from(site)
  //     .leftJoin(project, eq(site.projectId, project.id))
  //     .leftJoin(user, eq(site.createdById, user.id))
  //     .where(
  //       and(
  //         eq(site.uid, siteUid),
  //         eq(site.projectId, projectId)
  //       )
  //     )
  //     .limit(1);

  //   if (!siteData.length) {
  //     throw new NotFoundException('Site not found');
  //   }

  //   return siteData[0];
  // }

  // private async getSiteById(siteId: number) {
  //   const siteData = await this.drizzleService.db
  //     .select({
  //       uid: site.uid,
  //       name: site.name,
  //       description: site.description,
  //       status: site.status,
  //       originalGeometry: site.originalGeometry,
  //       metadata: site.metadata,
  //       createdAt: site.createdAt,
  //       updatedAt: site.updatedAt,
  //       project: {
  //         uid: project.uid,
  //         projectName: project.projectName,
  //         slug: project.slug,
  //       },
  //       createdBy: {
  //         uid: user.uid,
  //         name: user.displayName,
  //         email: user.email,
  //       }
  //     })
  //     .from(site)
  //     .leftJoin(project, eq(site.projectId, project.id))
  //     .leftJoin(user, eq(site.createdById, user.id))
  //     .where(eq(site.id, siteId))
  //     .limit(1);

  //   if (!siteData.length) {
  //     throw new NotFoundException('Site not found');
  //   }

  //   return siteData[0];
  // }

  async updateSite(
    projectId: number,
    siteUid: string,
    updateSiteDto: UpdateSiteDto,
    userId?: number,
    authorization?: string,
    onBehalfEmail?: string,
  ) {
    // First verify site exists and belongs to project
    const existingSite = await this.drizzleService.db
      .select({ id: site.id, remoteId: site.remoteId })
      .from(site)
      .where(
        and(
          eq(site.uid, siteUid),
          eq(site.projectId, projectId)
        )
      )
      .limit(1);

    if (!existingSite.length) {
      throw new NotFoundException('Site not found');
    }

    const updateData: any = {
      updatedAt: new Date(),
    };

    if (updateSiteDto.name !== undefined) updateData.name = updateSiteDto.name;
    if (updateSiteDto.description !== undefined) updateData.description = updateSiteDto.description;

    // Handle geoJSON update
    if (updateSiteDto.geoJSON !== undefined) {
      try {
        const rawGeometry = this.getGeoJSONForPostGIS(updateSiteDto.geoJSON);
        const geometry = this.strip2DGeometry(rawGeometry);
        updateData.location = sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geometry)}), 4326)`;
        updateData.originalGeometry = updateSiteDto.geoJSON;
      } catch (error) {
        throw new BadRequestException('Invalid GeoJSON provided');
      }
    }

    try {
      await this.drizzleService.db
        .update(site)
        .set(updateData)
        .where(
          and(
            eq(site.uid, siteUid),
            eq(site.projectId, projectId)
          )
        );

      this.auditService.log('site', {
        action: 'update',
        entityId: existingSite[0].id,
        entityUid: siteUid,
        userId,
        projectId,
        newValues: { ...updateSiteDto },
        source: 'web',
      });
    } catch (error) {
      console.error('updateSite error:', error);
      throw new BadRequestException('Failed to update site geometry');
    }

    // Best-effort: mirror the update onto the TTC backend (only if we already
    // have a remote id for this site, and only for platform-workspace
    // projects). On-behalf mode (workspace owner/admin impersonating a member)
    // uses the API key; otherwise the caller's bearer token. Never blocks the
    // TreeMapper update.
    if (
      existingSite[0].remoteId &&
      (onBehalfEmail || authorization) &&
      (await this.isTtcSyncAllowed(projectId))
    ) {
      try {
        const [current] = await this.drizzleService.db
          .select({
            name: site.name,
            status: site.status,
            originalGeometry: site.originalGeometry,
            projectUid: project.uid,
          })
          .from(site)
          .innerJoin(project, eq(site.projectId, project.id))
          .where(eq(site.id, existingSite[0].id))
          .limit(1);

        if (current?.projectUid) {
          const payload = {
            name: current.name,
            geometry: current.originalGeometry,
            status: current.status,
          };
          if (onBehalfEmail) {
            await this.ttcSyncService.updateSiteOnBehalf(
              current.projectUid,
              existingSite[0].remoteId,
              onBehalfEmail,
              payload,
            );
          } else {
            await this.ttcSyncService.updateSite(
              current.projectUid,
              existingSite[0].remoteId,
              authorization!,
              payload,
            );
          }
        }
      } catch (error) {
        console.error('TTC site update sync failed:', error?.message || error);
      }
    }

    return '';
  }

  /**
   * Manually (re)sync a site to the TTC backend. Used by the web "Sync to TTC"
   * action for sites whose create-time sync failed (no remote id yet).
   * Returns the remote id on success.
   */
  async syncSiteToTtc(
    membership: ProjectGuardResponse,
    siteUid: string,
    authorization?: string,
    onBehalfEmail?: string,
  ): Promise<{ remoteId: string | null; remoteSyncStatus: string | null }> {
    // Only platform-workspace projects may sync to the TTC backend.
    if (!(await this.projectsService.isPlatformProject(membership.projectId))) {
      throw new ForbiddenException(
        'Sync to Platform is only available for platform projects',
      );
    }

    const [current] = await this.drizzleService.db
      .select({
        id: site.id,
        name: site.name,
        status: site.status,
        originalGeometry: site.originalGeometry,
        remoteId: site.remoteId,
        projectUid: project.uid,
        reviewStatus: site.reviewStatus,
      })
      .from(site)
      .innerJoin(project, eq(site.projectId, project.id))
      .where(and(eq(site.uid, siteUid), eq(site.projectId, membership.projectId), isNull(site.deletedAt)))
      .limit(1);

    if (!current) {
      throw new NotFoundException('Site not found');
    }
    if (current.reviewStatus && current.reviewStatus !== 'approved') {
      throw new BadRequestException({
        message: 'This site is waiting for approval. It can be synced once it is approved.',
        code: 'site_not_published',
      });
    }

    if (current.remoteId) {
      // Already synced once; push the latest state instead of creating a duplicate.
      try {
        const payload = {
          name: current.name,
          geometry: current.originalGeometry,
          status: current.status,
        };
        // On-behalf mode (workspace owner/admin impersonating a member) uses the
        // API key; otherwise the caller's bearer token.
        if (onBehalfEmail) {
          await this.ttcSyncService.updateSiteOnBehalf(
            current.projectUid,
            current.remoteId,
            onBehalfEmail,
            payload,
          );
        } else {
          await this.ttcSyncService.updateSite(
            current.projectUid,
            current.remoteId,
            authorization!,
            payload,
          );
        }
        return { remoteId: current.remoteId, remoteSyncStatus: 'synced' };
      } catch (error) {
        console.error('TTC manual update sync failed:', error?.message || error);
        throw new BadRequestException('Failed to sync site to Platform');
      }
    }

    // Claim the create. TTC's create is not idempotent, so two clicks (or two
    // admins) used to make two remote sites. A claim older than two minutes
    // is treated as abandoned.
    const [claimed] = await this.drizzleService.db
      .update(site)
      .set({ remoteSyncStatus: 'syncing' })
      .where(and(
        eq(site.id, current.id),
        isNull(site.remoteId),
        sql`(${site.remoteSyncStatus} IS DISTINCT FROM 'syncing' OR ${site.updatedAt} < now() - interval '2 minutes')`,
      ))
      .returning({ id: site.id });
    if (!claimed) {
      throw new ConflictException({
        message: 'This site is already being synced. Refresh in a moment.',
        code: 'site_sync_in_progress',
      });
    }

    const result = await this.syncSiteToTtcBackend(
      current.id,
      current.projectUid,
      authorization,
      {
        name: current.name,
        geometry: current.originalGeometry,
        status: current.status,
      },
      onBehalfEmail,
    );

    if (result.remoteSyncStatus !== 'synced') {
      throw new BadRequestException('Failed to sync site to Platform');
    }
    return result;
  }

  // async updateSiteImages(
  //   projectId: number,
  //   siteUid: string,
  //   updateImagesDto: UpdateSiteImagesDto
  // ) {
  //   // First verify site exists and belongs to project
  //   const existingSite = await this.drizzleService.db
  //     .select({ id: site.id })
  //     .from(site)
  //     .where(
  //       and(
  //         eq(site.uid, siteUid),
  //         eq(site.projectId, projectId)
  //       )
  //     )
  //     .limit(1);

  //   if (!existingSite.length) {
  //     throw new NotFoundException('Site not found');
  //   }

  //   const updateData: any = {
  //     updatedAt: new Date(),
  //   };

  //   if (updateImagesDto.image !== undefined) updateData.image = updateImagesDto.image;
  //   if (updateImagesDto.imageCdn !== undefined) updateData.imageCdn = updateImagesDto.imageCdn;
  //   if (updateImagesDto.allImages !== undefined) updateData.allImages = updateImagesDto.allImages;

  //   await this.drizzleService.db
  //     .update(site)
  //     .set(updateData)
  //     .where(eq(site.id, existingSite[0].id));

  //   return this.getSiteById(existingSite[0].id);
  // }

  // async deleteSite(projectId: number, siteUid: string) {
  //   // First verify site exists and belongs to project
  //   const existingSite = await this.drizzleService.db
  //     .select({
  //       id: site.id,
  //       name: site.name
  //     })
  //     .from(site)
  //     .where(
  //       and(
  //         eq(site.uid, siteUid),
  //         eq(site.projectId, projectId)
  //       )
  //     )
  //     .limit(1);

  //   if (!existingSite.length) {
  //     throw new NotFoundException('Site not found');
  //   }

  //   // Soft delete by setting deletedAt
  //   await this.drizzleService.db
  //     .update(site)
  //     .set({
  //       deletedAt: new Date(),
  //       updatedAt: new Date(),
  //     })
  //     .where(eq(site.id, existingSite[0].id));

  //   return {
  //     message: `Site "${existingSite[0].name}" has been successfully deleted`,
  //     siteUid,
  //   };
  // }

  // async getsitetats(projectId: number) {
  //   const stats = await this.drizzleService.db
  //     .select({
  //       status: site.status,
  //       count: count(),
  //     })
  //     .from(site)
  //     .where(
  //       and(
  //         eq(site.projectId, projectId),
  //         // Exclude soft-deleted site
  //       )
  //     )
  //     .groupBy(site.status);

  //   const totalsite = stats.reduce((sum, stat) => sum + stat.count, 0);

  //   return {
  //     total: totalsite,
  //     byStatus: stats.reduce((acc, stat) => {
  //       acc[stat.status || 'unknown'] = stat.count;
  //       return acc;
  //     }, {} as Record<string, number>),
  //   };
  // }

  // ---------------------------------------------------------------------------
  // Site grid. See site-grid.ts for what is stored and why.
  // ---------------------------------------------------------------------------

  /**
   * Turn a site's grid on (building it from the current outline) or off.
   * Turning it on again rebuilds it, which is also how an admin makes the grid
   * fit an outline that has changed. Labels can move when that happens, so the
   * web asks before a rebuild. Turning it off keeps the stored grid, so the
   * labels come back unchanged if nothing else moved.
   */
  async setSiteGrid(projectId: number, siteUid: string, enabled: boolean, userId: number) {
    const [row] = await this.drizzleService.db
      .select({ id: site.id, metadata: site.metadata, hasLocation: sql<boolean>`${site.location} IS NOT NULL` })
      .from(site)
      .where(and(eq(site.uid, siteUid), eq(site.projectId, projectId), isNull(site.deletedAt)))
      .limit(1);
    if (!row) throw new NotFoundException('Site not found');

    const existing = parseSiteGrid((row.metadata as any)?.grid);
    let grid: SiteGridConfig;

    if (!enabled) {
      if (!existing) return null;
      grid = { ...existing, enabled: false };
    } else {
      if (!row.hasLocation) {
        throw new BadRequestException({ message: 'This site has no outline to build a grid on', code: 'site_grid_no_geometry' });
      }
      grid = await this.buildSiteGrid(row.id, SITE_GRID_DEFAULT_CELL_SIZE);
    }

    // Merge, never replace: metadata may hold other keys.
    await this.drizzleService.db
      .update(site)
      .set({ metadata: sql`COALESCE(${site.metadata}, '{}'::jsonb) || jsonb_build_object('grid', ${JSON.stringify(grid)}::jsonb)` })
      .where(eq(site.id, row.id));

    this.auditService.log('site', {
      action: 'update',
      entityId: row.id,
      entityUid: siteUid,
      userId,
      projectId,
      newValues: { grid: { enabled: grid.enabled, cols: grid.cols, rows: grid.rows, cellSize: grid.cellSize } },
      source: 'web',
    });

    return grid;
  }

  private async buildSiteGrid(siteId: number, cellSize: number): Promise<SiteGridConfig> {
    const SITE_GRID_MAX_VERTICES = 50_000;
    const extent = await this.drizzleService.db.execute(sql`
      SELECT ST_XMin(location) AS xmin, ST_YMin(location) AS ymin,
             ST_XMax(location) AS xmax, ST_YMax(location) AS ymax,
             ST_NPoints(location) AS points
      FROM ${site} WHERE ${site.id} = ${siteId}
    `);
    const e = (extent as any).rows?.[0];
    // Every cell is tested against the outline, so cost is cells x vertices.
    // Nothing capped the vertices, and a 400k-point outline under 20k cells
    // held a database connection for minutes.
    if (Number(e?.points) > SITE_GRID_MAX_VERTICES) {
      throw new BadRequestException({
        message: `This site outline is too detailed for a grid (${Number(e.points).toLocaleString('en')} points, the limit is ${SITE_GRID_MAX_VERTICES.toLocaleString('en')}). Simplify the outline and try again.`,
        code: 'site_grid_too_detailed',
      });
    }
    const xmin = Number(e?.xmin), ymin = Number(e?.ymin), xmax = Number(e?.xmax), ymax = Number(e?.ymax);
    if (![xmin, ymin, xmax, ymax].every(Number.isFinite)) {
      throw new BadRequestException({ message: 'This site has no outline to build a grid on', code: 'site_grid_no_geometry' });
    }

    const step = gridStep(cellSize, ymin);
    const cols = Math.max(1, Math.ceil((xmax - xmin) / step[0]));
    const rows = Math.max(1, Math.ceil((ymax - ymin) / step[1]));
    if (cols * rows > SITE_GRID_MAX_CELLS) {
      throw new BadRequestException({
        message: `This site is too large for a ${cellSize} m grid (${cols} x ${rows} cells, the limit is ${SITE_GRID_MAX_CELLS})`,
        code: 'site_grid_too_large',
      });
    }

    // Keep a cell when the site covers part of its inside. A cell the outline
    // only grazes along an edge or corner is left out.
    const cells = await this.drizzleService.db.execute(sql`
      SELECT r, c FROM ${site},
        generate_series(0, ${rows - 1}::int) AS r,
        generate_series(0, ${cols - 1}::int) AS c
      WHERE ${site.id} = ${siteId}
        AND ST_Intersects(location, ST_MakeEnvelope(
              ${xmin}::float8 + c * ${step[0]}::float8, ${ymin}::float8 + r * ${step[1]}::float8,
              ${xmin}::float8 + (c + 1) * ${step[0]}::float8, ${ymin}::float8 + (r + 1) * ${step[1]}::float8, 4326))
        AND NOT ST_Touches(location, ST_MakeEnvelope(
              ${xmin}::float8 + c * ${step[0]}::float8, ${ymin}::float8 + r * ${step[1]}::float8,
              ${xmin}::float8 + (c + 1) * ${step[0]}::float8, ${ymin}::float8 + (r + 1) * ${step[1]}::float8, 4326))
    `);
    const pairs = ((cells as any).rows ?? []).map((x: any) => ({ r: Number(x.r), c: Number(x.c) }));

    return {
      version: SITE_GRID_VERSION,
      enabled: true,
      cellSize,
      origin: [xmin, ymin],
      step,
      cols,
      rows,
      mask: buildMask(rows, pairs),
      builtAt: new Date().toISOString(),
    };
  }
}
