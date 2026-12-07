import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ProjectRoles } from '../projects/decorators/project-roles.decorator';
import { ProjectPermissionsGuard } from '../projects/guards/project-permissions.guard';
import {
  UserRateLimit,
  UserRateLimitGuard,
} from '../common/guards/user-rate-limit.guard';
import { Membership } from '../projects/decorators/membership.decorator';
import { ProjectGuardResponse } from '../projects/projects.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { DevicesService } from './devices.service';
import {
  SendDeviceNotificationDto,
  UpdateDeviceStateDto,
} from './dto/devices.dto';

@ApiTags('Devices')
@ApiBearerAuth()
@Controller('projects/:id/devices')
@UseGuards(JwtAuthGuard)
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Get()
  @ApiOperation({ summary: 'List devices of the project members' })
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async getDevices(@Membership() membership: ProjectGuardResponse) {
    return this.devicesService.getProjectDevices(membership.projectId, membership.userId);
  }

  // Each call puts a notification on every team phone, so the ceiling is per
  // admin rather than per IP: a crew on one hotspot must not share a budget.
  @Post('notify')
  @ApiOperation({ summary: 'Send a push notification to project devices' })
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard, UserRateLimitGuard)
  @UserRateLimit({ limit: 20, windowMs: 60 * 60 * 1000, name: 'device-notify' })
  async notify(
    @Membership() membership: ProjectGuardResponse,
    @Body() dto: SendDeviceNotificationDto,
    @CurrentUser() userData: User,
  ) {
    return this.devicesService.sendNotification(
      membership.projectId,
      dto,
      userData.id,
    );
  }

  @Patch(':deviceUid')
  @ApiOperation({
    summary: 'Activate or deactivate a device',
    description:
      'A deactivated device stays listed but stops receiving notifications. The next app open on that device re-activates it.',
  })
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async updateDeviceState(
    @Membership() membership: ProjectGuardResponse,
    @Param('deviceUid') deviceUid: string,
    @Body() dto: UpdateDeviceStateDto,
    @CurrentUser() userData: User,
  ) {
    return this.devicesService.setDeviceActive(
      membership.projectId,
      deviceUid,
      dto.isActive,
      userData.id,
    );
  }

  @Delete(':deviceUid')
  @ApiOperation({
    summary: 'Remove a device from the fleet',
    description:
      'Soft-deletes the device and drops its push alias. Meant for rows left behind by a reinstall, which mint a new device id. If the app is still installed, opening it registers the same device again.',
  })
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async removeDevice(
    @Membership() membership: ProjectGuardResponse,
    @Param('deviceUid') deviceUid: string,
    @CurrentUser() userData: User,
  ) {
    return this.devicesService.removeDevice(
      membership.projectId,
      deviceUid,
      userData.id,
    );
  }
}
