import { Module } from '@nestjs/common';
import { OfflineMapStyleController } from './offline-map-style.controller';
import { IpRateLimitGuard } from '../common/guards/ip-rate-limit.guard';

@Module({
  controllers: [OfflineMapStyleController],
  providers: [IpRateLimitGuard],
})
export class OfflineMapStyleModule {}
