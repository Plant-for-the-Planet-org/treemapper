import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ProjectRoles } from '../projects/decorators/project-roles.decorator';
import { ProjectPermissionsGuard } from '../projects/guards/project-permissions.guard';
import { Membership } from '../projects/decorators/membership.decorator';
import { ProjectGuardResponse } from '../projects/projects.service';
import { PatrolsService } from './patrols.service';
import { assertSiteAccess } from '../common/site-access';
import { ListPatrolsQueryDto, UploadPatrolDto } from './dto/patrols.dto';

@ApiTags('Patrols')
@ApiBearerAuth()
@Controller('patrols/projects/:projectId')
@UseGuards(JwtAuthGuard)
export class PatrolsController {
  constructor(private readonly patrolsService: PatrolsService) {}

  @Post('upload')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Upload one patrol recorded on a phone (idempotent on clientId)' })
  async upload(@Body() dto: UploadPatrolDto, @Membership() membership: ProjectGuardResponse) {
    // Reads need no site check: contributors only ever see their own patrols.
    assertSiteAccess(membership, dto.siteUid, 'write');
    return this.patrolsService.uploadPatrol(dto, membership);
  }

  // Contributors may call the reads too, but the service narrows them to their
  // own patrols. Owners and admins see every patrol of the project.
  @Get()
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'List patrols of a project, newest first' })
  async list(@Query() query: ListPatrolsQueryDto, @Membership() membership: ProjectGuardResponse) {
    return this.patrolsService.listPatrols(membership, query);
  }

  @Get(':patrolUid')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'One patrol with its track and photos' })
  async getOne(@Param('patrolUid') patrolUid: string, @Membership() membership: ProjectGuardResponse) {
    return this.patrolsService.getPatrol(membership, patrolUid);
  }

  @Delete(':patrolUid')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Delete a patrol (soft delete)' })
  async remove(@Param('patrolUid') patrolUid: string, @Membership() membership: ProjectGuardResponse) {
    return this.patrolsService.deletePatrol(membership, patrolUid);
  }
}
