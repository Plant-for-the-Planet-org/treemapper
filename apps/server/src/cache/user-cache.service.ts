import { Injectable } from "@nestjs/common";
import { ExtendedUser, User } from "src/users/entities/user.entity";
import { CacheService } from "./cache.service";
import { CACHE_KEYS, CACHE_TTL } from "./cache-keys";

export interface ImpersonationState {
    target: ExtendedUser;
    startedAt: number;
}

@Injectable()
export class UserCacheService {
    constructor(private cacheService: CacheService) { }

    private getUseAuthrKey(identifier: string): string {
        return CACHE_KEYS.USER.BY_AUTH0_ID(identifier)
    }

    private getImpersonationKey(adminAuth0Id: string): string {
        return CACHE_KEYS.USER.IMPERSONATING(adminAuth0Id);
    }

    async getUserByAuth(auth0Id: string): Promise<User | null> {
        return this.cacheService.get(this.getUseAuthrKey(auth0Id));
    }

    // While impersonating, request.user is the *target's* row carrying the
    // *admin's* auth0Id. Caching it under that auth0Id kept the admin signed
    // in as the target after exit (and past the 30-minute cap) until the
    // entry expired. So an impersonated user is never cached: the key is
    // dropped instead, and the next read loads the admin's real row.
    private isImpersonated(user: unknown): boolean {
        return (user as any)?.impersonated === true;
    }

    async setUserByAuth(user: User, auth0Id: string): Promise<void> {
        if (this.isImpersonated(user)) {
            await this.cacheService.delete(this.getUseAuthrKey(auth0Id));
            return;
        }
        await this.cacheService.set(this.getUseAuthrKey(auth0Id), user, CACHE_TTL.MEDIUM);
    }

    async refreshAuthUser(user: ExtendedUser): Promise<boolean> {
        try {
            await this.cacheService.delete(this.getUseAuthrKey(user.auth0Id));
            if (this.isImpersonated(user)) return true;
            await this.cacheService.set(this.getUseAuthrKey(user.auth0Id), user, CACHE_TTL.MEDIUM);
            return true
        } catch (error) {
            return false
        }
    }

    async invalidateUser(user: {
        auth0Id: string,
    }): Promise<void> {
        await this.cacheService.delete(this.getUseAuthrKey(user.auth0Id));
    }

    async setImpersonation(adminAuth0Id: string, state: ImpersonationState, ttlMs: number): Promise<boolean> {
        try {
            await this.cacheService.set(this.getImpersonationKey(adminAuth0Id), state, ttlMs);
            return true;
        } catch {
            return false;
        }
    }

    async getImpersonation(adminAuth0Id: string): Promise<ImpersonationState | null> {
        return this.cacheService.get(this.getImpersonationKey(adminAuth0Id));
    }

    async clearImpersonation(adminAuth0Id: string): Promise<void> {
        await this.cacheService.delete(this.getImpersonationKey(adminAuth0Id));
    }

    async setUserByAuthMigration(token: string, auth0Id: string): Promise<void> {
        await this.cacheService.set(this.getUseAuthrKeyMigration(auth0Id), token, CACHE_TTL.FOREVER);
    }

    private getUseAuthrKeyMigration(identifier: string): string {
        return CACHE_KEYS.USER.BY_AUTH0_MIGRATION(identifier)
    }


    async getUserByAuthMigration(auth0Id: string): Promise<string | null> {
        return await this.cacheService.get(this.getUseAuthrKeyMigration(auth0Id));
    }


    async userCacheClearService(auth0Id: string): Promise<void> {
        try {
            await this.cacheService.delete(this.getUseAuthrKey(auth0Id));
        } catch (error) {
        }
    }

}