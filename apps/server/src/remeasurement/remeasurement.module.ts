import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { DevicesModule } from '../devices/devices.module';
import { PushModule } from '../notification/push/push.module';
import { ProjectsModule } from '../projects/projects.module';
import { RemeasurementRemindersService } from './remeasurement-reminders.service';
import { RemeasurementController, RemeasurementMobileController } from './remeasurement.controller';
import { RemeasurementService } from './remeasurement.service';

@Module({
  imports: [DatabaseModule, ProjectsModule, PushModule, DevicesModule],
  controllers: [RemeasurementController, RemeasurementMobileController],
  providers: [RemeasurementService, RemeasurementRemindersService],
})
export class RemeasurementModule {}
