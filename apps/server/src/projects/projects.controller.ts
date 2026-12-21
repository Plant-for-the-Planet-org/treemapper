// src/projects/projects.controller.ts
import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Req,
  ParseIntPipe,
  Query,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ProjectGuardResponse, ProjectMembersAndInvitesResponse, ProjectsService } from './projects.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { AddProjectMemberDto } from './dto/add-project-member.dto';
import { UpdateProjectRoleDto } from './dto/update-project-role.dto';
import { UpdateExtraPermissionsDto } from './dto/update-extra-permissions.dto';
import { SuperAdminGuard } from '../auth/super-admin.guard';
import { InviteProjectLinkDto, InviteProjectMemberDto } from './dto/invite-project-member.dto';
import { AcceptInviteDto } from './dto/accept-invite.dto';
import { DeclineInviteDto } from './dto/decline-invite.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ProjectRoles } from './decorators/project-roles.decorator';
import { ProjectPermissionsGuard } from './guards/project-permissions.guard';
import { Public } from '../auth/public.decorator';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { User } from 'src/users/entities/user.entity';
import { Membership } from './decorators/membership.decorator';
import { user } from 'src/database/schema';
import { AddProjectImageDto } from './dto/add-project-image.dto';
import { PatchProjectDto } from './dto/patch-project.dto';
import { UserRateLimit, UserRateLimitGuard } from '../common/guards/user-rate-limit.guard';

@Controller('projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) { }

  @Post('/personal')
  createPersonal(@CurrentUser() userData): Promise<any> {
    return this.projectsService.createPersonalProject(userData);
  }


  @Get('')
  findProjectsAndWorkspace(@CurrentUser() user: User) {
    // return false
    return this.projectsService.findProjectsAndWorkspace(user);
  }

  @Post('')
  create(@Body() createProjectDto: CreateProjectDto, @CurrentUser() user: User): Promise<any> {
    return this.projectsService.createProject(createProjectDto, user);
  }

  @Post(':id/invites')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard, UserRateLimitGuard)
  // Each call sends an email from our address to any address given.
  @UserRateLimit({ limit: 50, windowMs: 60 * 60 * 1000, name: 'project-invite' })
  inviteMember(
    @Body() inviteDto: InviteProjectMemberDto,
    @Membership() membership: any,
    @CurrentUser() currentUser: User,
  ) {
    return this.projectsService.inviteMember(
      inviteDto.email,
      inviteDto.role,
      membership,
      currentUser,
      inviteDto.message,
    );
  }



  @Get(':id/allmembers')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async getProjectMembersAndInvitations(
    @Membership() membership: ProjectGuardResponse
  ): Promise<ProjectMembersAndInvitesResponse> {
    return this.projectsService.getProjectMembersAndInvitations(membership);
  }

  @Get(':id/team-activity')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async getProjectTeamActivity(
    @Membership() membership: ProjectGuardResponse,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.projectsService.getProjectTeamActivity(membership, {
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  // The project's full activity log (Admin > Activity log on the web). Same
  // owner/admin rule as team-activity; the service leaves out ipAddress.
  @Get(':id/audit-logs')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async getProjectActivityLogs(
    @Membership() membership: ProjectGuardResponse,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('action') action?: string,
    @Query('entityType') entityType?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.projectsService.getProjectActivityLogs(membership, {
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      action: action || undefined,
      entityType: entityType || undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    });
  }

  @Post(':id/invites/expire')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  expireInvite(
    @Body() declineInviteDto: DeclineInviteDto,
    @CurrentUser() currentUser: User,
    @Membership() membership: ProjectGuardResponse,
  ) {
    return this.projectsService.expireInvite(declineInviteDto.token, currentUser, membership.projectId);
  }


  @Get('/:id/links')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  getAllProjectInviteLink(@Membership() membership: ProjectGuardResponse,) {
    return this.projectsService.getProjectInviteLink(membership);
  }

  @Post(':id/invites/link')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  createInviteLink(
    @Body() inviteLinkDto: InviteProjectLinkDto,
    @Membership() membership: ProjectGuardResponse,
  ) {
    return this.projectsService.createInviteLink(
      membership,
      inviteLinkDto
    );
  }



  @Patch(':id/invites/:invite/link')
  @ProjectRoles('owner')
  @UseGuards(ProjectPermissionsGuard)
  removeInviteLink(@Param('invite') invite: string, @Membership() membership: any) {
    return this.projectsService.removeInviteLink(membership, invite);
  }




  @Get('invites/:invite/status')
  getProjectInviteStatus(@Param('invite') invite: string, @Req() req) {
    return this.projectsService.getProjectInviteStatus(invite, req.user.email);
  }

  @Post('invites/decline')
  declineInvite(@Body() declineInviteDto: DeclineInviteDto, @CurrentUser() userData: User) {
    return this.projectsService.declineInvite(declineInviteDto.token, userData.email, userData);
  }

  @Post('invites/accept')
  acceptInvite(@Body() acceptInviteDto: AcceptInviteDto, @CurrentUser() userData: User) {
    return this.projectsService.acceptInvite(acceptInviteDto.token, userData.id, userData.email, userData);
  }

  @Patch(':id/members/:memberId/role')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  updateMemberRole(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @Membership() membership: any,
    @Body() updateRoleDto: UpdateProjectRoleDto,
  ) {
    return this.projectsService.updateMemberRole(memberId, membership, updateRoleDto, id);
  }

  @Patch(':id/members/:memberId/extra-permissions')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  updateMemberExtraPermissions(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @Membership() membership: ProjectGuardResponse,
    @Body() dto: UpdateExtraPermissionsDto,
  ) {
    return this.projectsService.updateMemberExtraPermissions(memberId, membership, dto);
  }


  @Get('invites/:invite/status/link')
  getProjectSingleLinkStatus(@Param('invite') invite: string) {
    return this.projectsService.getProjectSingleLinkStatus(invite);
  }




  @Post('invites/accept/link')
  acceptInviteLink(@Body() acceptInviteDto: AcceptInviteDto, @CurrentUser() userData: User) {
    return this.projectsService.acceptLinkInvite(acceptInviteDto.token, userData.id, userData.email, userData);
  }


  @Delete(':id/members/:memberId')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  removeMember(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @Membership() membership: any,
    @CurrentUser() userData: User,
  ) {
    return this.projectsService.removeMember(memberId, membership, userData, id);
  }


  /**
   * One project in the shape of the `GET /projects` list, with the caller's
   * effective role. The list holds only projects the caller is a member of;
   * a workspace owner/admin can open any project in their workspace (the
   * guard treats them as a project admin), and the web loads such a project
   * through this route instead of listing every project of the workspace.
   */
  @Get(':id/access')
  @ProjectRoles('owner', 'admin', 'contributor', 'observer')
  @UseGuards(ProjectPermissionsGuard)
  getProjectAccess(@Membership() membership: ProjectGuardResponse) {
    return this.projectsService.getProjectAccessSummary(membership);
  }

  @Get(':id')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  findOne(@Membership() membership: ProjectGuardResponse) {
    return this.projectsService.findOne(membership.projectId);
  }



  @Patch(':id')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async update(
    @Body() updateProjectDto: PatchProjectDto,
    @Membership() membership: any,
    @CurrentUser() user: User,
  ): Promise<any> {
    await this.projectsService.assertCanChangePlatformSettings(membership.projectId, membership, user);
    return this.projectsService.updateProject(membership.projectId, updateProjectDto, membership.userId);
  }

  @Delete(':id')
  @ProjectRoles('owner')
  @UseGuards(ProjectPermissionsGuard)
  async remove(@Membership('id') member: ProjectGuardResponse, @CurrentUser() user) {
    // Same platform rule as settings: the UI hides delete when it is locked.
    await this.projectsService.assertCanChangePlatformSettings(member.projectId, member, user);
    return this.projectsService.remove(member, user);
  }

  @Get(':id/images')
  @ProjectRoles('owner', 'admin', 'contributor', 'observer')
  @UseGuards(ProjectPermissionsGuard)
  getProjectImages(@Membership() membership: ProjectGuardResponse) {
    return this.projectsService.getProjectImages(membership.projectId);
  }

  @Post(':id/images')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  addProjectImage(
    @Body() body: AddProjectImageDto,
    @Membership() membership: ProjectGuardResponse,
    @CurrentUser() user: User,
  ) {
    return this.projectsService.addProjectImage(membership.projectId, body, membership.userId);
  }

  @Delete(':id/images/:imageUid')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  deleteProjectImage(
    @Param('imageUid') imageUid: string,
    @Membership() membership: ProjectGuardResponse,
    @CurrentUser() user: User,
  ) {
    return this.projectsService.deleteProjectImage(membership.projectId, imageUid, membership.userId);
  }
}