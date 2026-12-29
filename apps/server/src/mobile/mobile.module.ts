import { Module } from '@nestjs/common';
import { MobileService } from './mobile.service';
import { MobileController } from './mobile.controller';
import { DatabaseModule } from '../database/database.module';
import { ProjectsModule } from 'src/projects/projects.module';
import { UsersModule } from 'src/users/users.module';
import { EmailModule } from 'src/email/email.module';
import { NotificationModule } from 'src/notification/notification.module';
import { AuthModule } from 'src/auth/auth.module';

@Module({
    imports: [DatabaseModule, ProjectsModule, UsersModule, EmailModule, NotificationModule, AuthModule],
    controllers: [MobileController],
    providers: [MobileService],
    exports: [MobileService],
})
export class MobileModule { }
