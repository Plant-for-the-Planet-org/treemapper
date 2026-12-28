// src/modules/interventions/interventions.controller.ts
import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Param,
  ParseIntPipe,
  Query,
  Delete,
  HttpException,
  HttpStatus,
  Patch,
  Put,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { InterventionsService, PaginatedInterventionsResponse, TransferInterventionOwnershipDto } from './interventions.service';
import {
  CreateInterventionDto,
  CreateWebInterventionDto,
  CreatePlannedInterventionDto,
  InterventionFieldEditDto,
  InterventionResponseDto,
  CreateInterventionBulkDto,
  CreateBulkSingleTreePlanDto,
  CreateCustomBulkDto,
  GetProjectInterventionsQueryDto,
  GetProjectInterventionsResponseDto,
  ProjectRecorderDto,
  UpdateInterventionSpeciesDto,
  BulkUpdateSpeciesDto,
  BulkUpdateStartDateDto,
  EditTreeDto,
  AddTreeRemeasurementDto,
} from './dto/interventions.dto';
import { EditInterventionDto } from './dto/edit-intervention.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard'; // Adjust import path
import { ProjectPermissionsGuard } from '../projects/guards/project-permissions.guard'; // Adjust import path
import { ProjectRoles } from 'src/projects/decorators/project-roles.decorator';
import { AllowWorkspaceAdminEdit } from 'src/projects/decorators/workspace-admin-edit.decorator';
import { assertSiteAccess } from '../common/site-access';
import { Membership } from 'src/projects/decorators/membership.decorator';
import { ProjectGuardResponse } from 'src/projects/projects.service';
import { CurrentUser } from 'src/auth/current-user.decorator';



@UseGuards(JwtAuthGuard)
@Controller('interventions')
export class InterventionsController {
  constructor(private readonly interventionsService: InterventionsService) { }

  @Post('/projects/:id/web')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  async createNewInterventionWeb(
    @Body() createInterventionDto: CreateWebInterventionDto,
    @Membership() membership: any
  ): Promise<InterventionResponseDto> {
    assertSiteAccess(membership, createInterventionDto?.plantProjectSite, 'write');
    return this.interventionsService.createNewInterventionWeb(createInterventionDto, membership);
  }

  @Post('/projects/:id/web/plan')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  async createPlannedInterventionWeb(
    @Body() dto: CreatePlannedInterventionDto,
    @Membership() membership: ProjectGuardResponse,
  ): Promise<any> {
    assertSiteAccess(membership, dto?.plantProjectSite, 'write');
    return this.interventionsService.createPlannedInterventionWeb(dto, membership);
  }

  @Post('/projects/:id/web/plan/bulk-single')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  async createBulkSingleTreePlanWeb(
    @Body() dto: CreateBulkSingleTreePlanDto,
    @Membership() membership: ProjectGuardResponse,
  ): Promise<any> {
    assertSiteAccess(membership, dto?.plantProjectSite, 'write');
    return this.interventionsService.createBulkSingleTreePlanWeb(dto, membership);
  }

  // Declared before '/projects/:id' only for readability: the extra path
  // segment means the two routes never collide.
  @Get('/projects/:id/recorders')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async getProjectRecorders(
    @Membership() membership: ProjectGuardResponse,
  ): Promise<ProjectRecorderDto[]> {
    return this.interventionsService.getProjectRecorders(membership.projectId);
  }

  @Get('/projects/:id')
  @ProjectRoles('owner', 'admin', 'contributor', 'observer')
  @UseGuards(ProjectPermissionsGuard)
  async findAllintervention(
    @Membership() membership: ProjectGuardResponse,
    @Query() queryDto: GetProjectInterventionsQueryDto,
  ): Promise<GetProjectInterventionsResponseDto> {
    return this.interventionsService.getProjectInterventions(
      membership.projectId,
      queryDto,
      membership.role,
      membership.userId,
      membership,
    );
  }


  @Get('/projects/:id/member/:interventionId/owner')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  async getMember(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('userId', ParseIntPipe) userId: number,
    @CurrentUser() req: any,
  ) {
    // @CurrentUser() is the user itself, not the request.
    const requesterId = req?.id;
    if (!requesterId) {
      throw new BadRequestException('User authentication required');
    }

    const member = await this.interventionsService.searchProjectMembers(
      projectId,
      userId,
    );

    if (!member) {
      throw new BadRequestException('Member not found in this project');
    }

    return member;
  }


  @Post('/projects/:id/bulk')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async bulkInterventionUpload(
    @Body() interventionData: CreateInterventionBulkDto[],
    @Membership() membership: any
  ): Promise<InterventionResponseDto> {
    return this.interventionsService.bulkInterventionUpload(interventionData, membership);
  }

  @Post('/projects/:id/custom-bulk')
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async customBulkInterventionUpload(
    @Body() dto: CreateCustomBulkDto,
    @Membership() membership: any
  ): Promise<any> {
    return this.interventionsService.customBulkInterventionUpload(dto, membership);
  }

  @Put(':interventionId/:id')
  @AllowWorkspaceAdminEdit()
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async editInterventionDetails(
    @Param('interventionId') interventionId: string,
    @Body() transferDto: InterventionFieldEditDto,
    @CurrentUser() req: any,
    @Membership() membership: ProjectGuardResponse,
  ): Promise<any> {
    // @CurrentUser() is the user itself, not the request.
    const requesterId = req?.id;
    return await this.interventionsService.interventionEdit(
      interventionId,
      transferDto,
      requesterId,
      membership.projectId,
    );
  }


  @Put(':interventionId/:id/owner')
  @AllowWorkspaceAdminEdit()
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async transferOwnership(
    @Param('interventionId') interventionRef: string,
    @Body() transferDto: TransferInterventionOwnershipDto,
    @CurrentUser() req: any,
    @Membership() membership: ProjectGuardResponse,
  ): Promise<any> {
    // The web client holds the intervention uid; older callers sent the id.
    const interventionId = await this.interventionsService.interventionIdFromRef(interventionRef, membership.projectId);
    if (!interventionId) {
      throw new NotFoundException('Intervention not found');
    }

    // Extract user ID from request (adjust based on your auth implementation)
    // @CurrentUser() is the user itself, not the request.
    const requesterId = req?.id;
    if (!requesterId) {
      throw new BadRequestException('User authentication required');
    }

    return await this.interventionsService.transferInterventionOwnership(
      interventionId,
      transferDto,
      requesterId,
      membership.projectId,
      membership,
    );
  }


  @Put(':interventionId/:id/:speciesId')
  @AllowWorkspaceAdminEdit()
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async updateInterventionSpecies(
    @Param('interventionId') interventionId: string,
    @Param('speciesId') speciesId: string,
    @Body() updateDto: UpdateInterventionSpeciesDto,
    @CurrentUser() user: any,
    @Membership() membership: ProjectGuardResponse,
  ) {
    try {
      const result = await this.interventionsService.updateInterventionSpecies(
        interventionId,
        speciesId,
        updateDto,
        user.id,
        membership.projectId,
      );
      return {
        success: true,
        message: 'Intervention species updated successfully',
        data: result,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      // Handle tree count exceeded error
      if (error.code === 'TREE_COUNT_EXCEEDS_SPECIES_COUNT') {
        throw new HttpException(
          {
            error: error.code,
            message: error.message,
            currentTreeCount: error.currentTreeCount,
            requestedSpeciesCount: error.requestedSpeciesCount,
            treeHids: error.treeHids,
          },
          HttpStatus.BAD_REQUEST,
        );
      }

      throw new HttpException(
        'Internal server error',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Put('/projects/:id/species/bulk')
  @AllowWorkspaceAdminEdit()
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async bulkUpdateInterventionSpecies(
    @Body() dto: BulkUpdateSpeciesDto,
    @Membership() membership: ProjectGuardResponse,
  ) {
    const result = await this.interventionsService.bulkUpdateInterventionSpecies(
      dto,
      membership,
    );
    return {
      success: true,
      message: 'Bulk species update applied successfully',
      data: result,
    };
  }

  @Put('/projects/:id/start-date/bulk')
  @AllowWorkspaceAdminEdit()
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async bulkUpdateInterventionStartDate(
    @Body() dto: BulkUpdateStartDateDto,
    @Membership() membership: ProjectGuardResponse,
  ) {
    const result = await this.interventionsService.bulkUpdateInterventionStartDate(dto, membership);
    return {
      success: true,
      message: 'Bulk start date update applied successfully',
      data: result,
    };
  }

  @Delete(':id/:interventionId')
  @ProjectRoles('owner', 'admin')
  @AllowWorkspaceAdminEdit()
  @UseGuards(ProjectPermissionsGuard)
  async deleteMyIntervention(@Param('interventionId') interventionId: string, @Membership() membership: ProjectGuardResponse,) {
    const data = await this.interventionsService.deleteMyIntervention(interventionId, membership.userId, membership.projectId);
    return data
  }

  /**
   * Comprehensive edit intervention endpoint
   * Allows editing: dates, description, geometry, species, image, site
   */
  @Put(':interventionId/:id/edit')
  @AllowWorkspaceAdminEdit()
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async editInterventionComprehensive(
    @Param('interventionId') interventionUid: string,
    @Body() editDto: EditInterventionDto,
    @CurrentUser() user: any,
    @Membership() membership: ProjectGuardResponse,
  ): Promise<any> {
    const requesterId = user?.id || user?.sub;
    if (!requesterId) {
      throw new BadRequestException('User authentication required');
    }

    try {
      const result = await this.interventionsService.editInterventionComprehensive(
        interventionUid,
        editDto,
        requesterId,
        membership.projectId,
        membership,
      );
      return {
        success: true,
        statusCode: 200,
        message: 'Intervention updated successfully',
        data: result,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      // Handle validation errors
      if (error.response?.errors) {
        throw new HttpException(
          {
            success: false,
            statusCode: 400,
            message: 'Validation failed',
            errors: error.response.errors,
          },
          HttpStatus.BAD_REQUEST,
        );
      }

      throw new HttpException(
        'Failed to update intervention',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Pre-validate edit operation without making changes
   * Returns validation results for frontend preview
   */
  @Post(':interventionId/:id/edit/validate')
  @AllowWorkspaceAdminEdit()
  @ProjectRoles('owner', 'admin')
  @UseGuards(ProjectPermissionsGuard)
  async preValidateEdit(
    @Param('interventionId') interventionUid: string,
    @Body() editDto: EditInterventionDto,
    @CurrentUser() user: any,
    @Membership() membership: ProjectGuardResponse,
  ): Promise<any> {
    const requesterId = user?.id || user?.sub;
    if (!requesterId) {
      throw new BadRequestException('User authentication required');
    }

    const result = await this.interventionsService.preValidateInterventionEdit(
      interventionUid,
      editDto,
      requesterId,
      membership.projectId,
      undefined,
      membership,
    );

    return {
      success: true,
      statusCode: 200,
      data: result,
    };
  }

  @Get(':id/map/all')
  @ProjectRoles('owner', 'admin', 'contributor', 'observer')
  @UseGuards(ProjectPermissionsGuard)
  async getProjectMap(req: any, res: any, @Membership() membership: ProjectGuardResponse,) {
    const data = await this.interventionsService.getProjectMapInterventions(membership.projectId, membership);
    return data
  }

  @Get(':id/sites/:siteUid/map')
  @ProjectRoles('owner', 'admin', 'contributor', 'observer')
  @UseGuards(ProjectPermissionsGuard)
  async getSiteMap(
    @Param('siteUid') siteUid: string,
    @Membership() membership: ProjectGuardResponse,
  ) {
    assertSiteAccess(membership, siteUid, 'read');
    return this.interventionsService.getSiteMapInterventions(membership.projectId, siteUid);
  }

  @Get(':id/map/tree')
  @ProjectRoles('owner', 'admin', 'contributor', 'observer')
  @UseGuards(ProjectPermissionsGuard)
  async getInterventionTrees(
    @Query('interventionId', ParseIntPipe) interventionId: number,
    @Membership() membership: ProjectGuardResponse,
  ) {
    // This took bare `req, res` parameters with no decorators, so both were
    // undefined and the route always failed. The intervention id comes from
    // the query and must belong to the project in the path, or any member of
    // one project could read another project's trees by number.
    const siteUid = await this.interventionsService.siteUidOfIntervention(interventionId, membership.projectId);
    if (siteUid === undefined) throw new NotFoundException('Intervention not found');
    assertSiteAccess(membership, siteUid, 'read');
    return this.interventionsService.getInterventionTrees(interventionId);
  }

  @Get(':id/intervention/:interventionId/detail')
  @ProjectRoles('owner', 'admin', 'contributor', 'observer')
  @UseGuards(ProjectPermissionsGuard)
  async getInterventionDetail(
    @Param('interventionId', ParseIntPipe) interventionId: number,
    @Membership() membership: ProjectGuardResponse,
  ): Promise<any> {
    const detailSite = await this.interventionsService.siteUidOfIntervention(interventionId, membership.projectId);
    if (detailSite !== undefined) assertSiteAccess(membership, detailSite, 'read');
    try {
      const data = await this.interventionsService.getInterventionFullDetail(
        interventionId,
        membership.projectId,
      );
      return { success: true, statusCode: 200, data };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        error?.message || 'Failed to fetch intervention detail',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('trees/:treeHid/:id/records')
  @ProjectRoles('owner', 'admin', 'contributor', 'observer')
  @UseGuards(ProjectPermissionsGuard)
  async getTreeRecords(
    @Param('treeHid') treeHid: string,
    @Membership() membership: ProjectGuardResponse,
  ): Promise<any> {
    const recordsSite = await this.interventionsService.siteUidOfTree(treeHid, membership.projectId);
    if (recordsSite !== undefined) assertSiteAccess(membership, recordsSite, 'read');
    try {
      const result = await this.interventionsService.getTreeRecords(
        treeHid,
        membership.projectId,
      );
      return { success: true, statusCode: 200, data: result };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        error.message || 'Failed to fetch tree records',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('trees/:treeHid/:id/detail')
  @ProjectRoles('owner', 'admin', 'contributor', 'observer')
  @UseGuards(ProjectPermissionsGuard)
  async getTreeDetail(
    @Param('treeHid') treeHid: string,
    @Membership() membership: ProjectGuardResponse,
  ): Promise<any> {
    const detailTreeSite = await this.interventionsService.siteUidOfTree(treeHid, membership.projectId);
    if (detailTreeSite !== undefined) assertSiteAccess(membership, detailTreeSite, 'read');
    try {
      const result = await this.interventionsService.getTreeDetail(
        treeHid,
        membership.projectId,
      );
      return { success: true, statusCode: 200, data: result };
    } catch (error: any) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        error.message || 'Failed to fetch tree detail',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Put('trees/:treeHid/:id/edit')
  @AllowWorkspaceAdminEdit()
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  async editTreeDetails(
    @Param('treeHid') treeHid: string,
    @Body() editDto: EditTreeDto,
    @CurrentUser() user: any,
    @Membership() membership: ProjectGuardResponse,
  ): Promise<any> {
    const requesterId = user?.id || user?.sub;
    if (!requesterId) {
      throw new BadRequestException('User authentication required');
    }

    const editSite = await this.interventionsService.siteUidOfTree(treeHid, membership.projectId);
    if (editSite !== undefined) assertSiteAccess(membership, editSite, 'write');
    await this.interventionsService.assertCanEditTree(membership, treeHid);
    try {
      const result = await this.interventionsService.editTree(
        treeHid,
        editDto,
        membership.projectId,
      );
      return {
        success: true,
        statusCode: 200,
        message: 'Tree updated successfully',
        data: result,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        error.message || 'Failed to update tree',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('trees/:treeHid/:id/remeasure')
  @ProjectRoles('owner', 'admin', 'contributor')
  @UseGuards(ProjectPermissionsGuard)
  async addTreeRemeasurement(
    @Param('treeHid') treeHid: string,
    @Body() dto: AddTreeRemeasurementDto,
    @CurrentUser() user: any,
    @Membership() membership: ProjectGuardResponse,
  ): Promise<any> {
    const requesterId = user?.id || user?.sub;
    if (!requesterId) {
      throw new BadRequestException('User authentication required');
    }

    const remeasureSite = await this.interventionsService.siteUidOfTree(treeHid, membership.projectId);
    if (remeasureSite !== undefined) assertSiteAccess(membership, remeasureSite, 'write');
    try {
      const result = await this.interventionsService.addTreeRemeasurement(
        treeHid,
        dto,
        membership.projectId,
        requesterId,
      );
      return {
        success: true,
        statusCode: 201,
        message: 'Remeasurement recorded successfully',
        data: result,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        error.message || 'Failed to record remeasurement',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

}