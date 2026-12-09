import { Controller, Get, Param, Query, Res, UseGuards } from '@nestjs/common';
import { FastifyReply } from 'fastify';
import { ApiTags, ApiOperation, ApiQuery, ApiResponse as SwaggerApiResponse } from '@nestjs/swagger';
import { Public } from 'src/auth/public.decorator';
import { EXTERNAL_DEFAULT_LIMIT, EXTERNAL_MAX_LIMIT, ExternalService } from './external.service';
import { ResponseUtil } from '../common/utils/response.util';
import { IpRateLimit, IpRateLimitGuard } from '../common/guards/ip-rate-limit.guard';

@ApiTags('External')
@Controller('external')
@Public()
// Public, read-only and unauthenticated: cap per-IP traffic so it cannot be
// used to scrape or to hammer the dyno during a live event.
@UseGuards(IpRateLimitGuard)
@IpRateLimit({ limit: 30, windowMs: 60 * 1000, name: 'external' })
export class ExternalController {
  constructor(private readonly externalService: ExternalService) {}

  @Get('project/:projectUid/interventions')
  @ApiOperation({
    summary: 'Published interventions of a project that has switched the external API on (public)',
  })
  @ApiQuery({ name: 'page', required: false, description: 'Page number, from 1' })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: `Items per page (default ${EXTERNAL_DEFAULT_LIMIT}, max ${EXTERNAL_MAX_LIMIT})`,
  })
  @SwaggerApiResponse({ status: 200, description: 'One page of interventions in legacy format' })
  @SwaggerApiResponse({ status: 404, description: 'Project not found or external API not enabled' })
  async getProjectInterventions(
    @Param('projectUid') projectUid: string,
    @Query('page') page: string | undefined,
    @Query('limit') limit: string | undefined,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<any> {
    try {
      const result = await this.externalService.getProjectInterventions(
        projectUid,
        Number(page) || 1,
        Number(limit) || EXTERNAL_DEFAULT_LIMIT,
      );
      const totalPages = Math.ceil(result.total / result.limit);
      reply.header('X-Total-Count', String(result.total));
      reply.header('X-Page', String(result.page));
      reply.header('X-Per-Page', String(result.limit));
      reply.header('X-Total-Pages', String(totalPages));
      // 5 minutes on top of the service's 10-minute cache keeps consumers
      // within the agreed 15 minutes. Lets browsers reuse the response, and
      // lets Cloudflare serve it if a cache rule covers this path, so repeat
      // loads never reach the dyno. Set only on success, so a 404 or 429 is
      // never cached.
      reply.header('Cache-Control', 'public, max-age=300, s-maxage=300');
      // `data` stays a plain array so existing readers keep working;
      // `pagination` is new alongside it.
      return {
        ...ResponseUtil.fetched(result.items, 'Interventions retrieved successfully', 'interventions_fetched'),
        pagination: { total: result.total, page: result.page, limit: result.limit, totalPages },
      };
    } catch (error: any) {
      if (error.status === 404) {
        // A real 404, so caches and clients do not treat it as data.
        reply.code(404);
        return ResponseUtil.notFound('Project not found', null, 'project_not_found');
      }
      throw error;
    }
  }
}
