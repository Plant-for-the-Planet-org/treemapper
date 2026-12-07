import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ProjectsModule } from '../projects/projects.module';
import { SatelliteCountsController } from './satellite-counts.controller';
import { SatelliteCountsService } from './satellite-counts.service';

// ProjectsModule provides ProjectPermissionsGuard and its ProjectsService.
@Module({
  imports: [DatabaseModule, ProjectsModule],
  controllers: [SatelliteCountsController],
  providers: [SatelliteCountsService],
})
export class SatelliteCountsModule {}
