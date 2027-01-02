import { Injectable } from "@nestjs/common";
import { CacheService } from "./cache.service";
import { CACHE_KEYS, CACHE_TTL } from "./cache-keys";
import { ProjectGuardResponse } from "src/projects/projects.service";
import { DrizzleService } from "../database/drizzle.service";
import { workspace } from "../database/schema";
import { and, eq, isNull } from "drizzle-orm";
import { PUBLISHED_PAGES_CACHE_KEY, publicPageCacheKeys } from "../public-page/public-page.types";

export interface ProjectAccessState {
    missing?: boolean;
    deleted?: boolean;
    status?: string;
}

@Injectable()
export class ProjectCacheService {
    constructor(private cacheService: CacheService, private drizzleService: DrizzleService) { }

    private getUserProjectKey(identifier: string): string {
        return CACHE_KEYS.PROJECT.BY_PID_UID(identifier)
    }

    async getUserProject(projectId: string, userId: number): Promise<ProjectGuardResponse | null> {
        return this.cacheService.get(this.getUserProjectKey(`${projectId}-${userId}`));
    }

    async setUserProject(projectId: string, userId: number, data: ProjectGuardResponse): Promise<void> {
        await this.cacheService.set(this.getUserProjectKey(`${projectId}-${userId}`), data, CACHE_TTL.MEDIUM);
    }

    // Drop one user's cached membership for one project. Needed whenever a
    // membership is removed or changed, since the entry otherwise lives on for
    // the whole MEDIUM TTL and the guard keeps answering with the old role.
    async invalidateUserProject(projectId: string, userId: number): Promise<void> {
        await this.cacheService.delete(this.getUserProjectKey(`${projectId}-${userId}`));
    }


    // Whether a project is deleted, and its status. Read by
    // ProjectPermissionsGuard on every project request, so it is cached, but
    // briefly: membership entries live for 50 minutes and must not keep a
    // deleted or suspended project usable for that long.
    private getProjectStateKey(projectUid: string): string {
        return `projstate:${projectUid}`;
    }

    async getProjectState(projectUid: string): Promise<ProjectAccessState | null | undefined> {
        return this.cacheService.get(this.getProjectStateKey(projectUid));
    }

    async setProjectState(projectUid: string, state: ProjectAccessState | null): Promise<void> {
        // null (no such project) is cached too, as { missing: true }.
        await this.cacheService.set(this.getProjectStateKey(projectUid), state ?? { missing: true }, 60 * 1000);
    }

    async invalidateProjectState(projectUid: string): Promise<void> {
        await this.cacheService.delete(this.getProjectStateKey(projectUid));
    }

    // The Impact Page of one project, and the list of published pages. Call it
    // after anything that changes what the page says or whether it may be up:
    // a page of a deleted or suspended project must not stay for the TTL.
    async invalidatePublicPage(projectUid: string, slug: string | null): Promise<void> {
        for (const key of publicPageCacheKeys(projectUid, slug)) {
            await this.cacheService.delete(key);
        }
        await this.cacheService.delete(PUBLISHED_PAGES_CACHE_KEY);
    }

    async refreshWorspaceId(workspaceUid: string, workspaceId: number): Promise<void> {
       try{
         await this.cacheService.delete(`work:${workspaceUid}`)
        await this.cacheService.set(`work:${workspaceUid}`, workspaceId, CACHE_TTL.FOREVER);
       }catch (error) {
           console.error(`Error refreshing workspace ID for ${workspaceUid}:`, error);
       }
    }

    /**
     * Cache first, then the database. This read the cache only, so after a
     * cache clear, a restart, an eviction, or for a workspace created since
     * boot, it answered null and project create and impersonation failed.
     */
    async getWorkspaceId(workspaceUid: string): Promise<number | null> {
        if (!workspaceUid) return null;
        const cached = await this.cacheService.get<number>(`work:${workspaceUid}`);
        if (cached) return cached;
        const [row] = await this.drizzleService.db
            .select({ id: workspace.id })
            .from(workspace)
            .where(and(eq(workspace.uid, workspaceUid), isNull(workspace.deletedAt)))
            .limit(1);
        if (!row) return null;
        await this.cacheService.set(`work:${workspaceUid}`, row.id, CACHE_TTL.FOREVER);
        return row.id;
    }

    async clearServerCache(){
        return this.cacheService.reset()
    }

    // async refreshAuthUser(user: User): Promise<void> {
    //     await this.cacheService.delete(this.getUseAuthrKey(user.auth0Id));
    //     await this.cacheService.set(this.getUseAuthrKey(user.auth0Id), user, CACHE_TTL.MEDIUM);
    // }

    // async invalidateUser(user: User): Promise<void> {
    //     await this.cacheService.delete(this.getUseAuthrKey(user.auth0Id));
    // }
}