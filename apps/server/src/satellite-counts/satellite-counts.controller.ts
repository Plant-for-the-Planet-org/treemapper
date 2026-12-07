import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ProjectRoles } from '../projects/decorators/project-roles.decorator';
import { ProjectPermissionsGuard } from '../projects/guards/project-permissions.guard';
import { Membership } from '../projects/decorators/membership.decorator';
import { ProjectGuardResponse } from '../projects/projects.service';
import { SatelliteCountsService } from './satellite-counts.service';
import { SaveSatelliteCountDto } from './dto/satellite-counts.dto';

// Reads follow the intervention detail page (owner, admin, contributor).
// Saving and deleting follow intervention editing (owner, admin).
@ApiTags('Satellite counts')
@ApiBearerAuth()
@Controller('satellite-counts/projects/:projectId/interventions/:interventionUid')
@UseGuards(JwtAuthGuard)
export class SatelliteCountsController {
  constructor(private readonly service: SatelliteCountsService) {}

  @Get()
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Saved satellite counts of an intervention, newest first (no points)' })
  async list(@Param('interventionUid') interventionUid: string, @Membership() membership: ProjectGuardResponse) {
    return this.service.list(membership, interventionUid);
  }

  @Get('latest')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'The current satellite count with its points, or null if none is saved' })
  async latest(@Param('interventionUid') interventionUid: string, @Membership() membership: ProjectGuardResponse) {
    return this.service.get(membership, interventionUid, null);
  }

  @Get(':countUid')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'One saved satellite count with its points' })
  async getOne(
    @Param('interventionUid') interventionUid: string,
    @Param('countUid') countUid: string,
    @Membership() membership: ProjectGuardResponse,
  ) {
    return this.service.get(membership, interventionUid, countUid);
  }

  @Post()
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Save a reviewed satellite count (adds a new current count; history is kept)' })
  async save(
    @Param('interventionUid') interventionUid: string,
    @Body() dto: SaveSatelliteCountDto,
    @Membership() membership: ProjectGuardResponse,
  ) {
    return this.service.save(membership, interventionUid, dto);
  }

  @Delete(':countUid')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Delete a saved satellite count (soft delete); the previous one becomes current' })
  async remove(
    @Param('interventionUid') interventionUid: string,
    @Param('countUid') countUid: string,
    @Membership() membership: ProjectGuardResponse,
  ) {
    return this.service.remove(membership, interventionUid, countUid);
  }
}
