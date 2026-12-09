import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { SiteService } from './sites.service';
import { SiteController } from './sites.controller';
import { TtcSyncService } from './ttc-sync.service';
import { DatabaseModule } from '../database/database.module';
import { ProjectsModule } from 'src/projects/projects.module';

@Module({
  imports: [
    DatabaseModule,
    ProjectsModule,
    // No redirects: every call carries a TTC key or the user's token, and
    // following a redirect would hand it to whatever host the answer names.
    HttpModule.register({ timeout: 30000, maxRedirects: 0 }),
  ],
  controllers: [SiteController],
  providers: [SiteService, TtcSyncService],
  exports: [SiteService],
})
export class SitesModule { }
