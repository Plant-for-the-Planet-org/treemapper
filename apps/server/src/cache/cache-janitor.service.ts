import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';

/**
 * Keeps the in-memory cache from growing without bound.
 *
 * cache-manager 7 stores everything in a plain Map inside Keyv (the
 * `store: 'memory'` option in cache.module.ts is ignored) and only drops an
 * expired entry when someone reads it. Rate-limit buckets, negative-cache
 * entries and one-off keys are rarely read again, so they piled up for the
 * life of the dyno, and anyone could add more by varying a URL.
 *
 * Every minute this removes expired entries, then, if the Map is still over
 * MAX_ENTRIES, the oldest ones (a Map iterates in insertion order). That is a
 * size cap, not true LRU: an evicted hot key is simply fetched again.
 *
 * Done here rather than by swapping the store because @nestjs/cache-manager
 * resolves a different keyv major than cache-manager does, and replacing the
 * store would mean a dependency change.
 */
@Injectable()
export class CacheJanitorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CacheJanitorService.name);
  private timer: NodeJS.Timeout | null = null;

  static readonly SWEEP_MS = 60 * 1000;
  static readonly MAX_ENTRIES = Number(process.env.CACHE_MAX_ENTRIES) || 50_000;

  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  onModuleInit() {
    this.timer = setInterval(() => this.sweep(), CacheJanitorService.SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** The Map behind the default Keyv store, or null if the store is not one. */
  private backingMap(): Map<string, unknown> | null {
    const stores = (this.cache as any)?.stores as Array<{ store?: unknown }> | undefined;
    const map = stores?.[0]?.store;
    return map instanceof Map ? (map as Map<string, unknown>) : null;
  }

  sweep(now = Date.now()): { expired: number; evicted: number } {
    const map = this.backingMap();
    if (!map) return { expired: 0, evicted: 0 };

    let expired = 0;
    for (const [key, entry] of map) {
      const expires = (entry as { expires?: unknown } | null)?.expires;
      if (typeof expires === 'number' && expires <= now) {
        map.delete(key);
        expired++;
      }
    }

    let evicted = 0;
    const over = map.size - CacheJanitorService.MAX_ENTRIES;
    if (over > 0) {
      for (const key of map.keys()) {
        if (evicted >= over) break;
        map.delete(key);
        evicted++;
      }
      this.logger.warn(`Cache over ${CacheJanitorService.MAX_ENTRIES} entries; evicted the ${evicted} oldest`);
    }
    return { expired, evicted };
  }
}
