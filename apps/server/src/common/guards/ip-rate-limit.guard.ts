import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BlockList, isIP } from 'node:net';
import { CacheService } from 'src/cache/cache.service';
import { isInternalCall, resolveClientIp } from '../utils/client-ip';

// PUBLIC_API_BLOCKED_IPS: comma-separated IPs or CIDR ranges refused outright
// (403) on every route. It is the lever for a caller that keeps polling at the
// rate limit's edge, when there is no WAF to block it at. main.ts applies it in
// an onRequest hook, before the request logger, so a refused request writes no
// log line. Read once at startup, so changing it needs a restart (a Heroku
// config change restarts the dyno by itself). Bad entries are skipped and
// logged, never fatal.
export function parseBlockedIps(raw: string | undefined): { list: BlockList; count: number; invalid: string[] } {
  const list = new BlockList();
  const invalid: string[] = [];
  let count = 0;
  for (const entry of (raw ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const [addr, bits] = entry.split('/');
    const family = isIP(addr);
    if (!family) {
      invalid.push(entry);
      continue;
    }
    const type = family === 6 ? 'ipv6' : 'ipv4';
    if (bits === undefined) {
      list.addAddress(addr, type);
    } else {
      const prefix = Number(bits);
      if (!Number.isInteger(prefix) || prefix < 0 || prefix > (family === 6 ? 128 : 32)) {
        invalid.push(entry);
        continue;
      }
      list.addSubnet(addr, prefix, type);
    }
    count++;
  }
  return { list, count, invalid };
}

export function isBlockedIp(list: BlockList, ip: string): boolean {
  const family = isIP(ip);
  return family ? list.check(ip, family === 6 ? 'ipv6' : 'ipv4') : false;
}

// Reusable per-IP rate limiter for PUBLIC (unauthenticated) endpoints. Mirrors
// the pattern in analytics/guards/analytics-rate-limit.guard.ts and reuses the
// shared CacheService (no new dependency). Limits are per-dyno because the cache
// store is in-memory; put a CDN/WAF (e.g. Cloudflare) in front for a hard,
// cross-instance ceiling. This guard is defence-in-depth, not the only control.

export interface IpRateLimitOptions {
  // Max requests allowed per IP within the window.
  limit: number;
  // Window length in milliseconds.
  windowMs: number;
  // Optional name to namespace the counter (defaults to method + route).
  name?: string;
  // Do not count calls the web app makes itself while building a page. They
  // all come from localhost, so they would share one counter across every
  // visitor, and one busy minute would fail them all.
  skipInternal?: boolean;
}

export const IP_RATE_LIMIT_KEY = 'ip_rate_limit_options';

export const IpRateLimit = (options: IpRateLimitOptions) =>
  SetMetadata(IP_RATE_LIMIT_KEY, options);

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

@Injectable()
export class IpRateLimitGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private cacheService: CacheService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<IpRateLimitOptions>(
      IP_RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );

    // No decorator on this route -> nothing to limit.
    if (!options) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    if (options.skipInternal && isInternalCall(request)) return true;
    const ip = this.resolveIp(request);
    // routeOptions.url is the route pattern (/api/x/:id). Fastify 5 removed
    // routerPath, so this used to fall back to the raw url, query string and
    // all, and a caller could reset the limit by changing ?anything=.
    const scope = options.name || `${request.method}:${request.routeOptions?.url ?? request.url}`;
    const key = `iprl:${scope}:${ip}`;
    const now = Date.now();
    const existing = await this.cacheService.get<RateLimitEntry>(key);

    if (existing && now < existing.resetTime) {
      if (existing.count >= options.limit) {
        const retryAfter = Math.ceil((existing.resetTime - now) / 1000);
        throw new HttpException(
          {
            message: 'Too many requests. Please slow down and try again later.',
            retryAfter,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      // Preserve the original window: keep resetTime, only bump the count.
      await this.cacheService.set<RateLimitEntry>(
        key,
        { count: existing.count + 1, resetTime: existing.resetTime },
        existing.resetTime - now,
      );
    } else {
      await this.cacheService.set<RateLimitEntry>(
        key,
        { count: 1, resetTime: now + options.windowMs },
        options.windowMs,
      );
    }

    return true;
  }

  // See common/utils/client-ip.ts: never the client-written left end of
  // x-forwarded-for, and cf-connecting-ip only when the request provably
  // came through Cloudflare.
  private resolveIp(request: any): string {
    return resolveClientIp(request);
  }
}
