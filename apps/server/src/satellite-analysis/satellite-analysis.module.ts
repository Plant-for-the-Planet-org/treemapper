import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { SatelliteAnalysisController } from './satellite-analysis.controller';
import { SatelliteAnalysisService } from './satellite-analysis.service';

// ProjectsModule provides ProjectPermissionsGuard and its ProjectsService.
@Module({
  imports: [ProjectsModule],
  controllers: [SatelliteAnalysisController],
  providers: [SatelliteAnalysisService],
})
export class SatelliteAnalysisModule {}
