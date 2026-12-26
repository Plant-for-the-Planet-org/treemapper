import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { ResponseUtil } from '../common/utils/response.util';
import { Membership } from '../projects/decorators/membership.decorator';
import { ProjectRoles } from '../projects/decorators/project-roles.decorator';
import { ProjectPermissionsGuard } from '../projects/guards/project-permissions.guard';
import type { ProjectGuardResponse } from '../projects/projects.service';
import type { ExtendedUser } from '../users/entities/user.entity';
import { RemeasurementSettingsDto } from './remeasurement.dto';
import { RemeasurementService } from './remeasurement.service';

@ApiTags('Remeasurement')
@ApiBearerAuth()
@Controller('projects/:id/remeasurement')
@UseGuards(ProjectPermissionsGuard)
export class RemeasurementController {
  constructor(private readonly remeasurement: RemeasurementService) {}

  @Get()
  @ProjectRoles('owner', 'admin')
  @ApiOperation({ summary: 'How often trees are measured again, and what is due now' })
  async get(@Membership() membership: ProjectGuardResponse) {
    const data = await this.remeasurement.overview(membership.projectId);
    return ResponseUtil.fetched(data, 'Remeasurement settings retrieved', 'remeasurement_fetched');
  }

  @Patch()
  @ProjectRoles('owner', 'admin')
  @ApiOperation({ summary: 'Change how often trees are measured again' })
  async update(@Membership() membership: ProjectGuardResponse, @Body() dto: RemeasurementSettingsDto) {
    const data = await this.remeasurement.update(membership.projectId, dto, membership.userId);
    return ResponseUtil.updated(data, 'Remeasurement settings updated', 'remeasurement_updated');
  }
}

@ApiTags('Mobile')
@ApiBearerAuth()
@Controller('mobile/remeasurement')
export class RemeasurementMobileController {
  constructor(private readonly remeasurement: RemeasurementService) {}

  @Get('due')
  @ApiOperation({ summary: 'When the trees this person can measure are due' })
  async due(@CurrentUser() user: ExtendedUser) {
    return ResponseUtil.fetched(await this.remeasurement.dueForPhone(user.id), 'Due trees retrieved', 'remeasurement_due');
  }
}
