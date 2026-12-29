import { Controller, Get, Param, Res, UseGuards } from '@nestjs/common';
import { FastifyReply } from 'fastify';
import { ApiTags, ApiOperation, ApiResponse as SwaggerApiResponse } from '@nestjs/swagger';
import { Public } from 'src/auth/public.decorator';
import { ExternalService } from './external.service';
import { SuccessResponse, ErrorResponse } from '../common/interfaces/response.interface';
import { ResponseUtil } from '../common/utils/response.util';
import { IpRateLimit, IpRateLimitGuard } from '../common/guards/ip-rate-limit.guard';

@ApiTags('External')
@Controller('external')
@Public()
// Public, read-only and unauthenticated: cap per-IP traffic so it cannot be
// used to scrape or to hammer the dyno during a live event. 10 a minute is
// plenty: a pp.eco page view is one request, and the data only changes every
// 10-15 minutes (see EXTERNAL_INTERVENTIONS_TTL_MS). It was 30, and a script
// polled at exactly that edge all day. Kept above a handful so an office or
// school behind one IP can still browse several projects.
@UseGuards(IpRateLimitGuard)
@IpRateLimit({ limit: 10, windowMs: 60 * 1000, name: 'external' })
export class ExternalController {
  constructor(private readonly externalService: ExternalService) {}

  @Get('project/:projectUid/interventions')
  @ApiOperation({ summary: 'Get all interventions for a project (public)' })
  @SwaggerApiResponse({ status: 200, description: 'Returns all interventions in legacy format' })
  @SwaggerApiResponse({ status: 404, description: 'Project not found' })
  async getProjectInterventions(
    @Param('projectUid') projectUid: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<SuccessResponse<any[]> | ErrorResponse> {
    try {
      const data = await this.externalService.getOpenProjectInterventions(projectUid);
      // 5 minutes on top of the service's 10-minute cache keeps consumers
      // within the agreed 15 minutes. Lets browsers reuse the response, and
      // lets Cloudflare serve it if a cache rule covers this path, so repeat
      // loads never reach the dyno. Set only on success, so a 404 or 429 is
      // never cached.
      reply.header('Cache-Control', 'public, max-age=300, s-maxage=300');
      return ResponseUtil.fetched(data, 'Interventions retrieved successfully', 'interventions_fetched');
    } catch (error: any) {
      if (error.status === 404) {
        return ResponseUtil.notFound('Project not found', null, 'project_not_found');
      }
      throw error;
    }
  }
}
