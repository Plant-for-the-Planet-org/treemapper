import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ProjectRoles } from '../decorators/project-roles.decorator';
import { ProjectPermissionsGuard } from '../guards/project-permissions.guard';
import { Membership } from '../decorators/membership.decorator';
import { SuperAdminGuard } from '../../auth/super-admin.guard';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { User } from 'src/users/entities/user.entity';
import { JoinDomainService } from './join-domain.service';
import {
  AddJoinDomainDto,
  JOIN_DOMAIN_REVIEW_FILTERS,
  JoinByDomainDto,
  JoinDomainReviewFilter,
  ReviewJoinDomainDto,
} from './join-domain.dto';

// A project's owners and admins manage its list of email domains. A domain they
// add starts as pending and matches nobody until a superadmin approves it.
@ApiTags('Project Join Domains')
@Controller('projects')
export class ProjectJoinDomainController {
  constructor(private readonly joinDomainService: JoinDomainService) {}

  @Get(':projectUid/join-domains')
  @ApiOperation({ summary: 'List the email domains whose new users may join this project' })
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  list(@Membership() membership: any) {
    return this.joinDomainService.listForProject(membership.projectId);
  }

  @Post(':projectUid/join-domains')
  @ApiOperation({ summary: 'Request a new email domain (needs superadmin approval)' })
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  add(@Membership() membership: any, @CurrentUser() currentUser: User, @Body() dto: AddJoinDomainDto) {
    return this.joinDomainService.addToProject(membership.projectId, currentUser.id, dto.domain);
  }

  @Delete(':projectUid/join-domains/:domainUid')
  @ApiOperation({ summary: 'Remove an email domain. People who already joined stay.' })
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  remove(@Membership() membership: any, @CurrentUser() currentUser: User, @Param('domainUid') domainUid: string) {
    return this.joinDomainService.removeFromProject(membership.projectId, currentUser.id, domainUid);
  }
}

// Superadmins approve or reject every requested domain, across all projects.
@ApiTags('Project Join Domains (superadmin)')
@Controller('admin/join-domains')
@UseGuards(SuperAdminGuard)
export class AdminJoinDomainController {
  constructor(private readonly joinDomainService: JoinDomainService) {}

  @Get()
  @ApiOperation({ summary: 'List domain requests. status = pending (default), approved, rejected or all.' })
  list(@Query('status') status?: string) {
    const filter = (status ?? 'pending') as JoinDomainReviewFilter;
    if (!JOIN_DOMAIN_REVIEW_FILTERS.includes(filter)) {
      throw new BadRequestException({
        message: `status must be one of: ${JOIN_DOMAIN_REVIEW_FILTERS.join(', ')}`,
        code: 'invalid_status',
      });
    }
    return this.joinDomainService.listForReview(filter);
  }

  @Patch(':domainUid')
  @ApiOperation({ summary: 'Approve or reject a domain request' })
  review(@Param('domainUid') domainUid: string, @CurrentUser() currentUser: User, @Body() dto: ReviewJoinDomainDto) {
    return this.joinDomainService.review(domainUid, currentUser.id, dto.decision, dto.note);
  }
}

// What the clients call for a user who is not on a team yet (web onboarding,
// the web dashboard banner, the mobile popup). The server decides whether they
// qualify; the clients only show the offer when `match` returns a project.
@ApiTags('Domain Join')
@Controller('domain-join')
export class DomainJoinController {
  constructor(private readonly joinDomainService: JoinDomainService) {}

  @Get('match')
  @ApiOperation({ summary: 'The project this user may join through their email domain, if any' })
  async match(@CurrentUser() currentUser: User) {
    return { match: await this.joinDomainService.findMatch(currentUser.id) };
  }

  @Post('join')
  @ApiOperation({ summary: 'Join the offered project as a contributor' })
  join(@CurrentUser() currentUser: User, @Body() dto: JoinByDomainDto) {
    return this.joinDomainService.join(currentUser.id, dto.projectUid, dto.source ?? 'web');
  }
}
