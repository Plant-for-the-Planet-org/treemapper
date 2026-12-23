import { Controller, Get, Param, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse as SwaggerApiResponse, ApiTags } from '@nestjs/swagger';
import { FastifyReply } from 'fastify';
import { Public } from '../auth/public.decorator';
import { IpRateLimit, IpRateLimitGuard } from '../common/guards/ip-rate-limit.guard';
import { ErrorResponse, SuccessResponse } from '../common/interfaces/response.interface';
import { ResponseUtil } from '../common/utils/response.util';
import { PublicPageService } from './public-page.service';
import { PublicProjectPage } from './public-page.types';

/**
 * The shareable public project page.
 *
 * Unauthenticated and uncached by the client, but the Next.js page in front of
 * it serves a statically regenerated copy, so this endpoint sees one request
 * per revalidation rather than one per visitor. The per-IP cap is the backstop
 * for anyone hitting it directly.
 *
 * Not to be confused with the two other public surfaces:
 * `/api/external/*` returns legacy-shaped intervention data, and
 * `/api/v1/public/*` is per-project API-key access.
 */
@ApiTags('Impact Page')
@Controller('public-page')
@Public()
@UseGuards(IpRateLimitGuard)
@IpRateLimit({ limit: 60, windowMs: 60 * 1000, name: 'public-page', skipInternal: true })
export class PublicPageController {
  constructor(private readonly publicPageService: PublicPageService) {}

  @Get()
  @ApiOperation({ summary: 'Addresses of all published Impact Pages, for the sitemap (public)' })
  @SwaggerApiResponse({ status: 200, description: 'Returns one slug (or uid) per published page' })
  async listPublishedPages(
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<SuccessResponse<string[]>> {
    const data = await this.publicPageService.listPublishedPages();
    reply.header('Cache-Control', 'public, max-age=60, s-maxage=300');
    return ResponseUtil.fetched(data, 'Published Impact Pages retrieved successfully', 'public_pages_listed');
  }

  @Get(':slugOrUid')
  @ApiOperation({ summary: 'Aggregate data for a project Impact Page (public)' })
  @SwaggerApiResponse({ status: 200, description: 'Returns everything the Impact Page renders' })
  @SwaggerApiResponse({ status: 404, description: 'No project, or its Impact Page is switched off' })
  async getPublicPage(
    @Param('slugOrUid') slugOrUid: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<SuccessResponse<PublicProjectPage> | ErrorResponse> {
    try {
      const data = await this.publicPageService.getPublicPage(slugOrUid);
      // max-age covers a browser hitting the API directly, s-maxage lets a CDN
      // (Cloudflare fronts this in production) absorb a share spike without a
      // single origin hit, and stale-while-revalidate keeps the edge warm
      // while it refetches. Aligned with the service's own 5-minute cache.
      reply.header('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
      return ResponseUtil.fetched(data, 'Impact Page retrieved successfully', 'public_page_fetched');
    } catch (error: any) {
      // A project whose page is off answers exactly like one that does not
      // exist, so the endpoint cannot be used to enumerate private projects.
      if (error?.status === 404) {
        // A real 404 on the wire: a CDN must never cache "not found" under the
        // success policy above, and it may only hold it briefly, so a page
        // that has just been switched on appears within a minute everywhere.
        reply.status(404);
        reply.header('Cache-Control', 'public, max-age=15, s-maxage=60');
        return ResponseUtil.notFound('Project not found', null, 'project_not_found');
      }
      throw error;
    }
  }
}
