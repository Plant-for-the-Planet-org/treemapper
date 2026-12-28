import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseArrayPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ProjectPermissionsGuard } from '../projects/guards/project-permissions.guard';
import { ProjectRoles } from 'src/projects/decorators/project-roles.decorator';
import { assertSiteAccess } from '../common/site-access';
import { Membership } from 'src/projects/decorators/membership.decorator';
import { ProjectGuardResponse } from 'src/projects/projects.service';
import { MonitoringPlotsService } from './monitoring-plots.service';
import {
  CreateMonitoringPlotDto,
  CreatePlotGroupDto,
  MonitoringPlotUploadResponseDto,
  UploadRemeasurementsDto,
  AddPlotPlantsDto,
  AddPlotObservationsDto,
  AddPlotImagesDto,
  UpdateMonitoringPlotDto,
  UpdatePlotGroupDto,
} from './dto/monitoring-plots.dto';

@ApiTags('Monitoring Plots')
@ApiBearerAuth()
@Controller('monitoring-plots')
@UseGuards(JwtAuthGuard)
export class MonitoringPlotsController {
  constructor(private readonly monitoringPlotsService: MonitoringPlotsService) {}

  @Post('projects/:projectId/upload')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Upload a single offline monitoring plot from mobile' })
  @ApiResponse({ status: 201, description: 'Monitoring plot uploaded', type: MonitoringPlotUploadResponseDto })
  async uploadPlot(
    @Body() dto: CreateMonitoringPlotDto,
    @Membership() membership: ProjectGuardResponse,
  ): Promise<MonitoringPlotUploadResponseDto> {
    assertSiteAccess(membership, dto.plantProjectSite, 'write');
    return this.monitoringPlotsService.uploadMonitoringPlot(dto, membership);
  }

  @Post('projects/:projectId/plots')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Create a monitoring plot from the web dashboard' })
  @ApiResponse({ status: 201, description: 'Monitoring plot created', type: MonitoringPlotUploadResponseDto })
  async createPlot(
    @Body() dto: CreateMonitoringPlotDto,
    @Membership() membership: ProjectGuardResponse,
  ): Promise<MonitoringPlotUploadResponseDto> {
    // Same persistence as a device sync, but recorded as source 'web' so the
    // project's web approval toggle applies and the audit trail is accurate.
    assertSiteAccess(membership, dto.plantProjectSite, 'write');
    return this.monitoringPlotsService.uploadMonitoringPlot(dto, membership, 'web');
  }

  @Post('projects/:projectId/upload/bulk')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Bulk upload offline monitoring plots from mobile' })
  @ApiResponse({ status: 201, description: 'Batch processed (per-plot results returned)' })
  async bulkUploadPlots(
    // The body is a top-level array, which the global ValidationPipe skips: it
    // validates an object's properties and has nothing to hang the item type on.
    // Without this pipe the whitelist and every bound in CreateMonitoringPlotDto
    // were silently off for this one route, while the single-plot route beside it
    // enforced them. ParseArrayPipe names the item type and re-applies the same
    // options, and caps how many plots one request may carry.
    @Body(new ParseArrayPipe({
      items: CreateMonitoringPlotDto,
      whitelist: true,
      forbidNonWhitelisted: true,
    }))
    dtos: CreateMonitoringPlotDto[],
    @Membership() membership: ProjectGuardResponse,
  ) {
    for (const dto of dtos) assertSiteAccess(membership, dto.plantProjectSite, 'write');
    return this.monitoringPlotsService.bulkUploadMonitoringPlots(dtos, membership);
  }

  @Post('projects/:projectId/remeasure')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Upload remeasurements for already-synced plot plants' })
  @ApiResponse({ status: 201, description: 'Remeasurements processed (per-tree results returned)' })
  async remeasure(
    @Body() dto: UploadRemeasurementsDto,
    @Membership() membership: ProjectGuardResponse,
  ) {
    const sites = await this.monitoringPlotsService.siteUidsOfTrees(
      membership.projectId,
      (dto.plants ?? []).map((p) => p.treeUid),
    );
    for (const siteUid of sites) assertSiteAccess(membership, siteUid, 'write');
    return this.monitoringPlotsService.addRemeasurements(dto, membership);
  }

  @Post('projects/:projectId/plants')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Add new plants to an already-uploaded plot' })
  @ApiResponse({ status: 201, description: 'Plants added (per-plant tree identities returned)' })
  async addPlants(
    @Body() dto: AddPlotPlantsDto,
    @Membership() membership: ProjectGuardResponse,
  ) {
    await this.assertPlotAccess(membership, dto.plotUid, 'write');
    return this.monitoringPlotsService.addPlotPlants(dto, membership);
  }

  @Post('projects/:projectId/observations')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Add new observations to an already-uploaded plot' })
  @ApiResponse({ status: 201, description: 'Observations added (per-observation uids returned)' })
  async addObservations(
    @Body() dto: AddPlotObservationsDto,
    @Membership() membership: ProjectGuardResponse,
  ) {
    await this.assertPlotAccess(membership, dto.plotUid, 'write');
    return this.monitoringPlotsService.addPlotObservations(dto, membership);
  }

  @Post('projects/:projectId/images')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Add photos to an already-uploaded plot' })
  @ApiResponse({ status: 201, description: 'Photos attached (stored filenames returned)' })
  async addImages(
    @Body() dto: AddPlotImagesDto,
    @Membership() membership: ProjectGuardResponse,
  ) {
    await this.assertPlotAccess(membership, dto.plotUid, 'write');
    return this.monitoringPlotsService.addPlotImages(dto, membership);
  }

  @Post('projects/:projectId/groups')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Create a plot group and attach uploaded plots' })
  @ApiResponse({ status: 201, description: 'Plot group created/updated' })
  async createGroup(
    @Body() dto: CreatePlotGroupDto,
    @Membership() membership: ProjectGuardResponse,
  ) {
    return this.monitoringPlotsService.createPlotGroup(dto, membership);
  }

  @Get('projects/:projectId')
  @ProjectRoles('owner', 'admin', 'contributor', 'observer')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'List monitoring plots for a project' })
  @ApiResponse({ status: 200, description: 'Returns the project monitoring plots' })
  async listPlots(
    @Membership() membership: ProjectGuardResponse,
    @Query('stats') stats?: string,
  ) {
    const includeStats = stats === 'true' || stats === '1';
    return this.monitoringPlotsService.listProjectPlots(membership.projectId, includeStats, membership);
  }

  @Get('projects/:projectId/sync')
  @ProjectRoles('owner', 'admin', 'contributor', 'observer')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({
    summary: 'Every plot in the project, shaped for a device to rebuild its local copy',
    description:
      'The whole set, not a delta: the device reconciles against it, so a plot '
      + 'missing from the list is one that was deleted. Pulled on demand when the '
      + 'user taps refresh, never on a timer.',
  })
  @ApiResponse({ status: 200, description: 'Returns the project plots with plants, timelines, observations and photos' })
  async syncPlotsToDevice(@Membership() membership: ProjectGuardResponse) {
    return this.monitoringPlotsService.getProjectPlotsForDevice(membership.projectId, membership);
  }

  @Get('projects/:projectId/plots/:plotUid')
  @ProjectRoles('owner', 'admin', 'contributor', 'observer')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Get full detail of a single monitoring plot' })
  @ApiResponse({ status: 200, description: 'Returns plot detail with plants, timelines and observations' })
  async getPlotDetail(
    @Param('plotUid') plotUid: string,
    @Membership() membership: ProjectGuardResponse,
  ) {
    await this.assertPlotAccess(membership, plotUid, 'read');
    return this.monitoringPlotsService.getPlotDetail(membership.projectId, plotUid, membership);
  }

  @Patch('projects/:projectId/plots/:plotUid')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Update a monitoring plot\'s metadata' })
  @ApiResponse({ status: 200, description: 'Returns the refreshed plot detail' })
  async updatePlot(
    @Param('plotUid') plotUid: string,
    @Body() dto: UpdateMonitoringPlotDto,
    @Membership() membership: ProjectGuardResponse,
  ) {
    await this.assertPlotAccess(membership, plotUid, 'write');
    await this.monitoringPlotsService.assertCanChangePlot(membership, plotUid);
    return this.monitoringPlotsService.updatePlot(membership.projectId, plotUid, dto, membership);
  }

  @Delete('projects/:projectId/plots/:plotUid')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Delete a monitoring plot (soft delete)' })
  @ApiResponse({ status: 200, description: 'Plot deleted' })
  async deletePlot(
    @Param('plotUid') plotUid: string,
    @Membership() membership: ProjectGuardResponse,
  ) {
    await this.assertPlotAccess(membership, plotUid, 'write');
    await this.monitoringPlotsService.assertCanChangePlot(membership, plotUid);
    return this.monitoringPlotsService.deletePlot(membership.projectId, plotUid, membership);
  }

  @Get('projects/:projectId/groups')
  @ProjectRoles('owner', 'admin', 'contributor', 'observer')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'List a project\'s plot groups with their member plots' })
  @ApiResponse({ status: 200, description: 'Returns the project plot groups' })
  async listGroups(@Membership() membership: ProjectGuardResponse) {
    return this.monitoringPlotsService.listProjectGroups(membership.projectId, membership);
  }

  @Patch('projects/:projectId/groups/:groupUid')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Rename a plot group and/or set its member plots' })
  @ApiResponse({ status: 200, description: 'Group updated' })
  async updateGroup(
    @Param('groupUid') groupUid: string,
    @Body() dto: UpdatePlotGroupDto,
    @Membership() membership: ProjectGuardResponse,
  ) {
    return this.monitoringPlotsService.updateGroup(membership.projectId, groupUid, dto, membership);
  }

  @Delete('projects/:projectId/groups/:groupUid')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Delete a plot group (soft delete; member plots untouched)' })
  @ApiResponse({ status: 200, description: 'Group deleted' })
  async deleteGroup(
    @Param('groupUid') groupUid: string,
    @Membership() membership: ProjectGuardResponse,
  ) {
    return this.monitoringPlotsService.deleteGroup(membership.projectId, groupUid, membership);
  }

  // Site limits for one plot. A plot that is not found is left to the
  // service, which answers its usual 404.
  private async assertPlotAccess(
    membership: ProjectGuardResponse,
    plotUid: string,
    mode: 'read' | 'write',
  ): Promise<void> {
    const siteUid = await this.monitoringPlotsService.siteUidOfPlot(membership.projectId, plotUid);
    if (siteUid !== undefined) assertSiteAccess(membership, siteUid, mode);
  }
}
