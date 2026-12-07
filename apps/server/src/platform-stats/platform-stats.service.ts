import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DrizzleService } from '../database/drizzle.service';
import { CacheService } from '../cache/cache.service';

export interface PlatformStats {
  /** Accounts that are not soft-deleted. */
  users: number;
  /** Projects that are not soft-deleted, leaving out the auto-made personal ones. */
  projects: number;
  /** Distinct countries set on a project or a user profile. */
  countries: number;
  generatedAt: string;
}

const CACHE_KEY = 'platform-stats:v1';
// Milliseconds, written out on purpose: the CACHE_TTL constants are not what
// their comments say (see CLAUDE.md, Known issues). These figures move slowly,
// so one hour is plenty fresh.
const CACHE_TTL_MS = 60 * 60 * 1000;

/**
 * Platform-wide headline numbers for the product page.
 *
 * Counts only, never names or locations, so it is safe to serve without auth.
 */
@Injectable()
export class PlatformStatsService {
  constructor(
    private readonly drizzleService: DrizzleService,
    private readonly cacheService: CacheService,
  ) {}

  async getStats(): Promise<PlatformStats> {
    const cached = await this.cacheService.get<PlatformStats>(CACHE_KEY);
    if (cached) return cached;

    // Country codes are char(3), so a two-letter code comes back space padded,
    // and older rows mix case. Trim and lower before counting.
    const result = await this.drizzleService.db.execute(sql`
      SELECT
        (SELECT count(*) FROM "user" WHERE deleted_at IS NULL)::int AS users,
        (SELECT count(*) FROM project WHERE deleted_at IS NULL AND is_personal = false)::int AS projects,
        (SELECT count(DISTINCT c) FROM (
           SELECT lower(trim(country)) AS c FROM project WHERE deleted_at IS NULL
           UNION
           SELECT lower(trim(country)) FROM "user" WHERE deleted_at IS NULL
         ) AS countries
         WHERE c IS NOT NULL AND c <> '')::int AS countries
    `);

    const row = (result.rows?.[0] ?? {}) as { users?: number; projects?: number; countries?: number };
    const stats: PlatformStats = {
      users: Number(row.users ?? 0),
      projects: Number(row.projects ?? 0),
      countries: Number(row.countries ?? 0),
      generatedAt: new Date().toISOString(),
    };

    await this.cacheService.set(CACHE_KEY, stats, CACHE_TTL_MS);
    return stats;
  }
}
