import { AnalyticsController } from '../analytics/analytics.controller';
import { InterventionsController } from '../interventions/interventions.controller';
import { MonitoringPlotsService } from '../monitoring-plots/monitoring-plots.service';
import { SiteController } from '../sites/sites.controller';
import { isPlatformWorkspace } from './platform-project.util';
import { ProjectsService } from './projects.service';

// A drizzle stand-in: every query on it resolves to the next prepared answer.
const fakeDb = (answers: any[][]) => {
  const next = () => {
    const rows = answers.shift() ?? [];
    const q: any = new Proxy(() => q, {
      get: (_t, key) => (key === 'then' ? (ok: any) => Promise.resolve(rows).then(ok) : () => q),
      apply: () => q,
    });
    return q;
  };
  return { select: next };
};

describe('isPlatformWorkspace', () => {
  it.each([
    [{ slug: 'platform-projects', type: 'private' }, true],
    [{ slug: 'other', type: 'platform' }, true],
    [{ slug: 'private-projects', type: 'private' }, false],
    [undefined, false],
  ])('%p is %p', (workspace, expected) => {
    expect(isPlatformWorkspace(workspace)).toBe(expected);
  });
});

describe('the project list', () => {
  it('sends the platform flag and the rights that really count', async () => {
    const row = (uid: string, projectRole: string, extraPermissions: string[] | null, type: string) => ({
      project: { uid, deletedAt: null }, projectRole, extraPermissions,
      workspace: { uid: 'ws', slug: 'x', type },
    });
    const service: any = Object.create(ProjectsService.prototype);
    service.drizzleService = {
      db: fakeDb([[
        row('a', 'contributor', ['add_site'], 'platform'),
        row('b', 'observer', ['add_site'], 'private'),
        row('c', 'owner', null, 'private'),
      ], []]),
    };
    const { data } = await service.findProjectsAndWorkspace({ id: 1 });
    expect(data.projects.map((p: any) => [p.uid, p.isPlatform, p.extraPermissions])).toEqual([
      ['a', true, ['add_site']],
      ['b', false, []],
      ['c', false, []],
    ]);
  });
});

describe('what an observer may call', () => {
  const roles = (controller: any, method: string): string[] =>
    Reflect.getMetadata('projectRoles', controller.prototype[method]);

  it.each([
    [SiteController, 'getAllSites'],
    [SiteController, 'getProjectSitesMap'],
    [InterventionsController, 'findAllintervention'],
    [InterventionsController, 'getProjectMap'],
    [InterventionsController, 'getSiteMap'],
    [InterventionsController, 'getInterventionTrees'],
    [InterventionsController, 'getInterventionDetail'],
    [AnalyticsController, 'getProjectKPIs'],
    [AnalyticsController, 'getProjectLeaderboard'],
  ])('reads %p %s', (controller: any, method) => {
    expect(roles(controller, method)).toContain('observer');
  });

  it('writes nothing in these controllers', () => {
    for (const controller of [SiteController, InterventionsController, AnalyticsController] as any[]) {
      for (const name of Object.getOwnPropertyNames(controller.prototype)) {
        const handler = controller.prototype[name];
        const verb = Reflect.getMetadata('method', handler);
        // RequestMethod.GET is 0.
        if (verb) expect([name, roles(controller, name) ?? []]).not.toEqual([name, expect.arrayContaining(['observer'])]);
      }
    }
  });
});

describe('canChange on a plot', () => {
  const ask = async (membership: any) => {
    const service: any = Object.create(MonitoringPlotsService.prototype);
    service.drizzleService = {
      db: fakeDb([[{ interventionId: 5, recordedById: 7, uid: 'plot', siteUid: 'site_1', center: null }]]),
    };
    const plot = await service.getPlotDetail(1, 'plot', { projectId: 1, siteAccess: 'all_sites', ...membership });
    expect(plot).not.toHaveProperty('recordedById');
    return plot.canChange;
  };

  it.each([
    ['an admin', { role: 'admin', userId: 1 }, true],
    ['the contributor who recorded it', { role: 'contributor', userId: 7 }, true],
    ['another contributor', { role: 'contributor', userId: 8 }, false],
    ['the recorder, now an observer', { role: 'observer', userId: 7 }, false],
    ['the recorder with read only sites', { role: 'contributor', userId: 7, siteAccess: 'read_only' }, false],
  ])('%s: %p', async (_who, membership, expected) => {
    expect(await ask(membership)).toBe(expected);
  });
});
