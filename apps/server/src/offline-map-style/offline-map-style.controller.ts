import { BadRequestException, Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { FastifyReply } from 'fastify';
import { ApiOperation, ApiTags, ApiResponse as SwaggerApiResponse } from '@nestjs/swagger';
import { Public } from 'src/auth/public.decorator';
import { IpRateLimit, IpRateLimitGuard } from '../common/guards/ip-rate-limit.guard';
import {
  buildOfflineMapStyle,
  OfflineMapStyleError,
  OfflineMapStyleQuery,
} from './offline-map-style';

// Lives under /api/external/ on purpose: MapLibre reads this response as a
// style document, so it must not be wrapped in the response envelope, and the
// interceptor already leaves that prefix alone. No auth, because the native
// downloader cannot send our bearer token, and nothing here is private: the
// body is built only from the query string.
@ApiTags('External')
@Controller('external/offline-map-style')
@Public()
@UseGuards(IpRateLimitGuard)
// One request per offline area a user saves, so this is generous. Its own
// bucket, so it never eats into the interventions API's limit.
@IpRateLimit({ limit: 60, windowMs: 60 * 1000, name: 'offline-map-style' })
export class OfflineMapStyleController {
  @Get()
  @ApiOperation({
    summary: 'Map style for downloading an offline area in the mobile app (public)',
  })
  @SwaggerApiResponse({ status: 200, description: 'A MapLibre style document' })
  @SwaggerApiResponse({ status: 400, description: 'A template is missing, malformed or not allowed' })
  getStyle(
    @Query() query: OfflineMapStyleQuery,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    try {
      const style = buildOfflineMapStyle(query);
      // Same query, same body, forever: let any cache keep it for a day.
      reply.header('Cache-Control', 'public, max-age=86400');
      return style;
    } catch (error) {
      if (error instanceof OfflineMapStyleError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}
