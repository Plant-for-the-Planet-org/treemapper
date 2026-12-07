import { BadRequestException, Controller, Delete, Get, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ProjectRoles } from '../projects/decorators/project-roles.decorator';
import { ProjectPermissionsGuard } from '../projects/guards/project-permissions.guard';
import { SatelliteAnalysisService } from './satellite-analysis.service';
import { Membership } from '../projects/decorators/membership.decorator';

// Running an analysis follows saving a satellite count (owner, admin): only
// they see the Satellite Count editor, and only their result can be saved.
@ApiTags('Satellite analysis')
@ApiBearerAuth()
@Controller('satellite-analysis/projects/:projectId/analyses')
@UseGuards(JwtAuthGuard)
export class SatelliteAnalysisController {
  constructor(private readonly service: SatelliteAnalysisService) {}

  @Post()
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Start a tree count: multipart image, aoi and params, forwarded as is' })
  async submit(@Req() req: FastifyRequest, @Membership() membership: { projectId: number }) {
    const contentType = req.headers['content-type'];
    // main.ts keeps multipart bodies as raw bytes for exactly this route.
    if (!contentType?.startsWith('multipart/form-data') || !Buffer.isBuffer(req.body)) {
      throw new BadRequestException('Send the image as multipart/form-data.');
    }
    return this.service.submit(membership.projectId, contentType, req.body);
  }

  @Get(':jobId')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Status and progress of a tree count' })
  async status(@Param('jobId') jobId: string, @Membership() membership: { projectId: number }) {
    return this.service.status(membership.projectId, jobId);
  }

  @Get(':jobId/result')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Detected trees as GeoJSON; 409 until the count is done' })
  async result(@Param('jobId') jobId: string, @Membership() membership: { projectId: number }) {
    return this.service.result(membership.projectId, jobId);
  }

  @Get(':jobId/overlay')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'The captured image with the detected trees drawn on it' })
  async overlay(
    @Param('jobId') jobId: string,
    @Query('mode') mode: string | undefined,
    @Res() reply: FastifyReply,
    @Membership() membership: { projectId: number },
  ) {
    const { body, contentType } = await this.service.overlay(membership.projectId, jobId, mode === 'transparent' ? 'transparent' : 'annotated');
    // Raw bytes, not the JSON envelope.
    reply.header('Content-Type', contentType).header('Cache-Control', 'private, max-age=3600').send(body);
  }

  @Delete(':jobId')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  @ApiOperation({ summary: 'Drop a tree count; cancels it if still running' })
  async remove(@Param('jobId') jobId: string, @Membership() membership: { projectId: number }) {
    return this.service.remove(membership.projectId, jobId);
  }
}
