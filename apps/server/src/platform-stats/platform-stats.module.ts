import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { IpRateLimitGuard } from '../common/guards/ip-rate-limit.guard';
import { PlatformStatsController } from './platform-stats.controller';
import { PlatformStatsService } from './platform-stats.service';

@Module({
  imports: [DatabaseModule],
  controllers: [PlatformStatsController],
  providers: [PlatformStatsService, IpRateLimitGuard],
})
export class PlatformStatsModule {}
