import { buildTreeSummary, TreeSummaryRow } from './tree-summary';

const row = (over: Partial<TreeSummaryRow>): TreeSummaryRow => ({
  projectUid: 'proj_a',
  projectName: 'Alpha',
  type: 'multi-tree-registration',
  migrated: false,
  trees: '0',
  interventions: '0',
  lastRegisteredAt: null,
  ...over,
});

describe('buildTreeSummary', () => {
  it('returns zeros for a user with nothing registered', () => {
    expect(buildTreeSummary([])).toEqual({
      totals: { trees: 0, interventions: 0, projects: 0, lastRegisteredAt: null },
      migrated: { trees: 0, interventions: 0 },
      byType: [],
      projects: [],
    });
  });

  it('adds up totals, types and projects from grouped rows', () => {
    const s = buildTreeSummary([
      row({ trees: '120', interventions: '3', lastRegisteredAt: '2026-05-01T00:00:00Z' }),
      row({ type: 'single-tree-registration', trees: '4', interventions: '4', lastRegisteredAt: '2026-06-01T00:00:00Z' }),
      row({ projectUid: 'proj_b', projectName: 'Beta', trees: '30', interventions: '1', lastRegisteredAt: '2026-01-01T00:00:00Z' }),
    ]);

    expect(s.totals).toEqual({
      trees: 154,
      interventions: 8,
      projects: 2,
      lastRegisteredAt: '2026-06-01T00:00:00.000Z',
    });
    expect(s.byType).toEqual([
      { type: 'multi-tree-registration', trees: 150, interventions: 4 },
      { type: 'single-tree-registration', trees: 4, interventions: 4 },
    ]);
    expect(s.projects.map((p) => [p.uid, p.trees, p.interventions, p.lastRegisteredAt])).toEqual([
      ['proj_a', 124, 7, '2026-06-01T00:00:00.000Z'],
      ['proj_b', 30, 1, '2026-01-01T00:00:00.000Z'],
    ]);
  });

  it('counts old generic registrations in the totals and reports them apart', () => {
    const s = buildTreeSummary([
      row({ trees: '10', interventions: '1' }),
      row({ type: 'generic-tree-registration', migrated: true, trees: '500', interventions: '2' }),
    ]);

    expect(s.totals.trees).toBe(510);
    expect(s.migrated).toEqual({ trees: 500, interventions: 2 });
    expect(s.byType[0]).toEqual({ type: 'generic-tree-registration', trees: 500, interventions: 2 });
  });

  it('merges the migrated and new rows of the same type into one type entry', () => {
    const s = buildTreeSummary([
      row({ type: 'generic-tree-registration', trees: '5', interventions: '1' }),
      row({ type: 'generic-tree-registration', migrated: true, trees: '7', interventions: '1' }),
    ]);
    expect(s.byType).toEqual([{ type: 'generic-tree-registration', trees: 12, interventions: 2 }]);
    expect(s.projects).toHaveLength(1);
  });

  it('accepts numbers or strings and treats null or junk as zero', () => {
    const s = buildTreeSummary([
      row({ trees: 8, interventions: 2, lastRegisteredAt: new Date('2026-02-02T00:00:00Z') }),
      row({ type: 'fencing', trees: null, interventions: '1', lastRegisteredAt: 'not a date' }),
    ]);
    expect(s.totals).toEqual({ trees: 8, interventions: 3, projects: 1, lastRegisteredAt: '2026-02-02T00:00:00.000Z' });
  });

  it('orders projects with equal trees by name, so the list is stable', () => {
    const s = buildTreeSummary([
      row({ projectUid: 'p2', projectName: 'Zeta', trees: '5', interventions: '1' }),
      row({ projectUid: 'p1', projectName: 'Alpha', trees: '5', interventions: '1' }),
    ]);
    expect(s.projects.map((p) => p.name)).toEqual(['Alpha', 'Zeta']);
  });
});
