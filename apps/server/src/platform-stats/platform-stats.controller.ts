import { Controller, Get, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { FastifyReply } from 'fastify';
import { Public } from '../auth/public.decorator';
import { IpRateLimit, IpRateLimitGuard } from '../common/guards/ip-rate-limit.guard';
import { SuccessResponse } from '../common/interfaces/response.interface';
import { ResponseUtil } from '../common/utils/response.util';
import { PlatformStats, PlatformStatsService } from './platform-stats.service';

/**
 * Headline numbers for the public product page: total users, projects and
 * countries. Unauthenticated, counts only, cached for an hour.
 */
@ApiTags('Platform stats')
@Controller('platform-stats')
@Public()
@UseGuards(IpRateLimitGuard)
@IpRateLimit({ limit: 60, windowMs: 60 * 1000, name: 'platform-stats' })
export class PlatformStatsController {
  constructor(private readonly platformStatsService: PlatformStatsService) {}

  @Get()
  @ApiOperation({ summary: 'Total users, projects and countries on TreeMapper (public)' })
  async getStats(@Res({ passthrough: true }) reply: FastifyReply): Promise<SuccessResponse<PlatformStats>> {
    const data = await this.platformStatsService.getStats();
    reply.header('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
    return ResponseUtil.fetched(data, 'Platform stats retrieved successfully', 'platform_stats_fetched');
  }
}
