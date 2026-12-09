// src/projects/projects.module.ts
import { UserRateLimitGuard } from '../common/guards/user-rate-limit.guard';
import { Module } from '@nestjs/common';
import { ProjectsService } from './projects.service';
import { ProjectsController } from './projects.controller';
import { ProjectApiKeyController } from './project-api-key.controller';
import { ProjectApiKeyService } from './project-api-key.service';
import { AdminJoinDomainController, DomainJoinController, ProjectJoinDomainController } from './join-domains/join-domain.controller';
import { JoinDomainService } from './join-domains/join-domain.service';
import { DatabaseModule } from '../database/database.module';
import { ProjectPermissionsGuard } from './guards/project-permissions.guard';
import { SuperAdminGuard } from '../auth/super-admin.guard';
import { EmailModule } from '../email/email.module';
import { NotificationModule } from 'src/notification/notification.module';
import { MemoryCacheMoudle } from 'src/cache/cache.module';

@Module({
  imports: [DatabaseModule,EmailModule, NotificationModule, MemoryCacheMoudle],
  controllers: [ProjectsController, ProjectApiKeyController, ProjectJoinDomainController, AdminJoinDomainController, DomainJoinController],
  providers: [ProjectsService, ProjectApiKeyService, JoinDomainService, ProjectPermissionsGuard, SuperAdminGuard, UserRateLimitGuard],
  exports: [ProjectsService],
})
export class ProjectsModule {}