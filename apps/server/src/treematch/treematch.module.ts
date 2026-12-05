import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { DatabaseModule } from '../database/database.module';
import { ProjectsModule } from '../projects/projects.module';
import { TreeMatchController } from './treematch.controller';
import { TreeMatchService } from './treematch.service';
import { TtcContributionsClient } from './ttc-contributions.client';
import { ServedContributionsRegistry } from './served-contributions.registry';
import { TreeMatchRulesService } from './automatch/treematch-rules.service';
import { TreeMatchAutomatchService } from './automatch/treematch-automatch.service';

@Module({
  imports: [
    DatabaseModule,
    // ProjectPermissionsGuard depends on it.
    ProjectsModule,
    // No redirects: every call carries a TTC key or the user's token, and
    // following a redirect would hand it to whatever host the answer names.
    HttpModule.register({ timeout: 30000, maxRedirects: 0 }),
  ],
  controllers: [TreeMatchController],
  providers: [
    TreeMatchService,
    TtcContributionsClient,
    ServedContributionsRegistry,
    TreeMatchRulesService,
    TreeMatchAutomatchService,
  ],
})
export class TreeMatchModule {}
