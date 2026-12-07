import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ProjectsModule } from '../projects/projects.module';
import { PatrolsController } from './patrols.controller';
import { PatrolsService } from './patrols.service';

// ProjectsModule provides ProjectPermissionsGuard and the ProjectsService it
// depends on (same wiring as DevicesModule).
@Module({
  imports: [DatabaseModule, ProjectsModule],
  controllers: [PatrolsController],
  providers: [PatrolsService],
})
export class PatrolsModule {}
