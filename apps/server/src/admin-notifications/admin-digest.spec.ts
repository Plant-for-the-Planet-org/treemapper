import * as handlebars from 'handlebars';
import { adminActivityTemplate } from '../email/templates/adminActivity';
import {
  Activity,
  activitySubject,
  isEmpty,
  linkOrigin,
  MAX_ITEMS_PER_SECTION,
  nextRunAt,
  parseRecipients,
  renderActivity,
  windowEndAt,
} from './admin-digest';

const MIN = 60 * 1000;
const empty = (): Activity => ({ approvals: [], species: [], domains: [], projects: [] });

describe('scan windows', () => {
  it('aligns window ends to the interval and waits for the lag', () => {
    const t = Date.UTC(2026, 11, 16, 10, 13);
    expect(new Date(windowEndAt(t, 10 * MIN, 2 * MIN)).toISOString()).toBe('2026-12-16T10:10:00.000Z');
    // 10:11 is within the lag of 10:10, so 10:00 is the newest safe end.
    const early = Date.UTC(2026, 11, 16, 10, 11);
    expect(new Date(windowEndAt(early, 10 * MIN, 2 * MIN)).toISOString()).toBe('2026-12-16T10:00:00.000Z');
  });

  it('runs the next scan one interval plus the lag after the cursor', () => {
    const end = Date.UTC(2026, 11, 16, 10, 10);
    expect(new Date(nextRunAt(end, 10 * MIN, 2 * MIN)).toISOString()).toBe('2026-12-16T10:22:00.000Z');
  });
});

describe('parseRecipients', () => {
  it('splits, lower-cases and de-duplicates', () => {
    expect(parseRecipients(' A@x.org, b@y.org;a@x.org\nc@z.org ').valid).toEqual(['a@x.org', 'b@y.org', 'c@z.org']);
  });

  it('reports what is not an address', () => {
    const r = parseRecipients('ok@x.org, nope, @bad.org');
    expect(r.valid).toEqual(['ok@x.org']);
    expect(r.invalid).toEqual(['nope', '@bad.org']);
  });

  it('handles unset', () => {
    expect(parseRecipients(undefined)).toEqual({ valid: [], invalid: [] });
  });
});

describe('subject', () => {
  it('names a single kind', () => {
    expect(
      activitySubject({
        ...empty(),
        approvals: [{ workspaceUid: 'w1', workspaceName: 'Platform', projectUid: 'p1', projectName: 'A', interventions: 3, sites: 0 }],
      }),
    ).toBe('3 interventions waiting for approval');
    expect(
      activitySubject({
        ...empty(),
        approvals: [{ workspaceUid: 'w1', workspaceName: 'Platform', projectUid: 'p1', projectName: 'A', interventions: 0, sites: 1 }],
      }),
    ).toBe('1 site waiting for approval');
    expect(
      activitySubject({
        ...empty(),
        approvals: [
          { workspaceUid: 'w1', workspaceName: 'Platform', projectUid: 'p1', projectName: 'A', interventions: 2, sites: 0 },
          { workspaceUid: 'w1', workspaceName: 'Platform', projectUid: 'p2', projectName: 'B', interventions: 0, sites: 2 },
        ],
      }),
    ).toBe('New interventions and sites waiting for approval');
    expect(
      activitySubject({
        ...empty(),
        species: [
          { workspaceUid: 'w', workspaceName: 'W', projectName: 'P', actorName: 'Ana', scientificName: 'Q', commonName: null },
        ],
      }),
    ).toBe('New species request');
    expect(
      activitySubject({
        ...empty(),
        projects: [{ workspaceName: 'Platform', projectUid: 'p', projectName: 'X', actorName: null }],
      }),
    ).toBe('New project in the platform workspace');
  });

  it('is general when several kinds are present', () => {
    expect(
      activitySubject({
        ...empty(),
        domains: [{ workspaceUid: 'w', workspaceName: 'W', projectName: 'P', actorName: null, domain: 'school.org' }],
        projects: [{ workspaceName: 'Platform', projectUid: 'p', projectName: 'X', actorName: null }],
      }),
    ).toBe('New requests to review in TreeMapper');
  });
});

describe('renderActivity', () => {
  const activity: Activity = {
    approvals: [
      { workspaceUid: 'w1', workspaceName: 'Platform', projectUid: 'small', projectName: 'Small', interventions: 0, sites: 1 },
      { workspaceUid: 'w1', workspaceName: 'Platform', projectUid: 'big', projectName: 'Big', interventions: 40, sites: 2 },
    ],
    species: [
      { workspaceUid: null, workspaceName: null, projectName: null, actorName: null, scientificName: 'Quercus robur', commonName: 'Oak' },
    ],
    domains: [{ workspaceUid: 'ws 1', workspaceName: 'Schools', projectName: 'Trees', actorName: 'Ana', domain: 'school.org' }],
    projects: [{ workspaceName: 'Platform', projectUid: 'new', projectName: 'New one', actorName: ' Bo ' }],
  };

  it('builds sections in order with links', () => {
    const { context } = renderActivity(activity, 'https://app.example.org/');
    expect(context.sections.map((s) => s.title)).toEqual([
      'Waiting for approval',
      'Species requests',
      'Email domains to approve',
      'New projects in the platform workspace',
    ]);
    const [approvals, species, domains, projects] = context.sections;
    expect(approvals.items[0]).toEqual({
      title: 'Big',
      detail: '40 interventions and 2 sites on the approval board',
      url: 'https://app.example.org/workspace/w1/approvals',
    });
    expect(approvals.items[1].detail).toBe('1 site on the approval board');
    expect(species.items[0]).toEqual({ title: 'Quercus robur (Oak)', detail: 'Someone asked for it', url: null });
    expect(domains.items[0].url).toBe('https://app.example.org/workspace/ws%201/domains');
    expect(projects.items[0].detail).toBe('Created by Bo');
  });

  it('links from the site root even when DASHBOARD_URL has a path', () => {
    const { context } = renderActivity(activity, 'https://app.example.org/dashboard/');
    expect(context.sections[0].items[0].url).toBe('https://app.example.org/workspace/w1/approvals');
    expect(context.sections[2].items[0].url).toBe('https://app.example.org/workspace/ws%201/domains');
  });

  it('linkOrigin keeps only scheme and host', () => {
    expect(linkOrigin('https://app.example.org/dashboard?x=1')).toBe('https://app.example.org');
    expect(linkOrigin('http://localhost:3000')).toBe('http://localhost:3000');
    expect(linkOrigin('app.example.org')).toBe('');
    expect(linkOrigin('')).toBe('');
  });

  it('leaves links out with no dashboard URL', () => {
    const { context } = renderActivity(activity, '');
    expect(context.sections.flatMap((s) => s.items).every((i) => i.url === null)).toBe(true);
  });

  it('cuts long lists', () => {
    const many: Activity = {
      ...empty(),
      projects: Array.from({ length: MAX_ITEMS_PER_SECTION + 5 }, (_, i) => ({
        workspaceName: 'Platform',
        projectUid: `p${i}`,
        projectName: `P${i}`,
        actorName: null,
      })),
    };
    const [s] = renderActivity(many, '').context.sections;
    expect(s.items).toHaveLength(MAX_ITEMS_PER_SECTION);
    expect(s.more).toBe('And 5 more.');
  });

  it('renders through the template and escapes user text', () => {
    const evil: Activity = {
      ...empty(),
      projects: [{ workspaceName: 'Platform', projectUid: 'p', projectName: '<script>x</script>', actorName: null }],
    };
    const html = handlebars.compile(adminActivityTemplate)(renderActivity(evil, 'https://a.org').context);
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(html).not.toContain('<script>x');
    expect(html).toContain('https://a.org/project/p/overview');
  });

  it('isEmpty', () => {
    expect(isEmpty(empty())).toBe(true);
    expect(isEmpty(activity)).toBe(false);
  });
});
