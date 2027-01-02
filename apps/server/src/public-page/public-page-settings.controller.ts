import { BadRequestException, Body, Controller, Get, Patch, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse as SwaggerApiResponse, ApiTags } from '@nestjs/swagger';
import { ProjectRoles } from '../projects/decorators/project-roles.decorator';
import { Membership } from '../projects/decorators/membership.decorator';
import { ProjectPermissionsGuard } from '../projects/guards/project-permissions.guard';
import type { ProjectGuardResponse } from '../projects/projects.service';
import { ErrorResponse, SuccessResponse } from '../common/interfaces/response.interface';
import { ResponseUtil } from '../common/utils/response.util';
import { PublicPageSettingsDto } from './dto/public-page-settings.dto';
import { PublicPageService } from './public-page.service';
import {
  PUBLIC_PAGE_THEMES,
  PublicPagePhoto,
  PublicPageSettings,
  PublicPageTheme,
  PublicProjectPage,
} from './public-page.types';

/**
 * Reading and changing a project's public page settings.
 *
 * A separate controller from `PublicPageController` on purpose: that one is
 * `@Public()` at the class level, and hanging an authenticated write off it
 * would be one decorator away from publishing a write endpoint to the open
 * internet.
 *
 * Owner or admin only. Turning this on puts a project's work on a public URL
 * that search engines will index, which is not a contributor's decision to
 * make.
 */
@ApiTags('Impact Page')
@Controller('projects/:id/public-page')
export class PublicPageSettingsController {
  constructor(private readonly publicPageService: PublicPageService) {}

  @Get('settings')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: "Read a project's Impact Page settings" })
  async getSettings(
    @Membership() membership: ProjectGuardResponse,
  ): Promise<SuccessResponse<PublicPageSettings & { automaticCover: string | null }> | ErrorResponse> {
    const settings = await this.publicPageService.getSettings(membership.projectId);
    return ResponseUtil.fetched(settings, 'Impact Page settings retrieved', 'public_page_settings_fetched');
  }

  @Patch('settings')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: "Change a project's Impact Page settings" })
  @SwaggerApiResponse({ status: 200, description: 'Returns the settings as stored' })
  async updateSettings(
    @Membership() membership: ProjectGuardResponse,
    @Body() dto: PublicPageSettingsDto,
  ): Promise<SuccessResponse<PublicPageSettings> | ErrorResponse> {
    const settings = await this.publicPageService.updateSettings(membership.projectId, dto);
    return ResponseUtil.updated(settings, 'Impact Page settings updated', 'public_page_settings_updated');
  }

  /**
   * Photos the photos block can be given, for the picker in the layout editor.
   *
   * Owner or admin, like everything else here. It lists only what the public
   * page could already show (published records, non-private gallery images),
   * but it reaches back further than the 12 the page uses, so it stays behind
   * the same guard as the preview rather than on the open endpoint.
   */
  @Get('photos')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'List photos that can be chosen for the Impact Page (owner or admin)' })
  async listPhotos(
    @Membership() membership: ProjectGuardResponse,
    @Query('offset') offsetRaw?: string,
    @Query('limit') limitRaw?: string,
  ): Promise<SuccessResponse<{ items: PublicPagePhoto[]; hasMore: boolean }> | ErrorResponse> {
    const offset = Math.max(0, Math.floor(Number(offsetRaw) || 0));
    const limit = Math.min(60, Math.max(1, Math.floor(Number(limitRaw) || 30)));

    const data = await this.publicPageService.listPhotoCandidates(membership.projectId, offset, limit);
    return ResponseUtil.fetched(data, 'Photos retrieved', 'public_page_photos_fetched');
  }

  /**
   * The public page payload for someone allowed to see it before it is public.
   *
   * This is the protected half of the preview. The rendered page lives at
   * `/preview/:projectUid/:theme` in the web app, outside the public `/p/`
   * namespace, precisely so that it goes through this guard rather than
   * through the unauthenticated read.
   *
   * It ignores the `enabled` flag, which is what makes a preview useful: the
   * point is to look at the page before publishing it.
   */
  @Get('preview')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Render data for an Impact Page preview (owner or admin)' })
  @SwaggerApiResponse({ status: 200, description: 'The page payload, whether or not it is published' })
  @SwaggerApiResponse({ status: 403, description: 'Not an owner or admin of this project' })
  async getPreview(
    @Membership() membership: ProjectGuardResponse,
    @Query('theme') theme?: string,
  ): Promise<SuccessResponse<PublicProjectPage> | ErrorResponse> {
    if (theme && !PUBLIC_PAGE_THEMES.includes(theme as PublicPageTheme)) {
      throw new BadRequestException(`Unknown theme. Expected one of: ${PUBLIC_PAGE_THEMES.join(', ')}`);
    }

    const data = await this.publicPageService.getPreview(
      membership.projectId,
      theme as PublicPageTheme | undefined,
    );
    return ResponseUtil.fetched(data, 'Preview retrieved', 'public_page_preview_fetched');
  }
}
