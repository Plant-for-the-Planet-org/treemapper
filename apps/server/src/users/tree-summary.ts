/**
 * Summary of the trees one person registered through TreeMapper, for their
 * profile on the Platform (TMP-82).
 *
 * The Platform profile already shows donated trees, self-planted trees and
 * gifts from its own backend. This adds the trees a person recorded in
 * TreeMapper. The numbers follow the same rules as the project dashboard:
 * published records only, no planned work, no monitoring plots.
 *
 * Old Platform registrations that were migrated into TreeMapper are counted
 * like any other intervention, but are also reported on their own
 * (`migrated`), so a client that already shows those registrations from the
 * Platform backend can avoid counting them twice.
 *
 * Kept free of DI and the database so it can be tested on its own.
 */

/** One row of the grouped query: per project, per type, per origin. */
export type TreeSummaryRow = {
  projectUid: string;
  projectName: string;
  type: string;
  migrated: boolean;
  trees: number | string | null;
  interventions: number | string | null;
  lastRegisteredAt: Date | string | null;
};

export type TreeCount = { trees: number; interventions: number };

export type TreeSummary = {
  totals: TreeCount & { projects: number; lastRegisteredAt: string | null };
  /** Part of `totals` that came from migrated Platform registrations. */
  migrated: TreeCount;
  byType: (TreeCount & { type: string })[];
  projects: (TreeCount & { uid: string; name: string; lastRegisteredAt: string | null })[];
};

// Postgres returns SUM/COUNT as strings (bigint/numeric); never trust the type.
function toInt(value: number | string | null | undefined): number {
  const n = typeof value === 'string' ? Number(value) : value ?? 0;
  return Number.isFinite(n) ? Math.max(0, Math.round(n as number)) : 0;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function later(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

export function buildTreeSummary(rows: TreeSummaryRow[]): TreeSummary {
  const totals = { trees: 0, interventions: 0 };
  const migrated = { trees: 0, interventions: 0 };
  let lastRegisteredAt: string | null = null;
  const byType = new Map<string, TreeCount>();
  const projects = new Map<string, TreeCount & { uid: string; name: string; lastRegisteredAt: string | null }>();

  for (const row of rows) {
    const trees = toInt(row.trees);
    const interventions = toInt(row.interventions);
    const at = toIso(row.lastRegisteredAt);

    totals.trees += trees;
    totals.interventions += interventions;
    lastRegisteredAt = later(lastRegisteredAt, at);

    if (row.migrated) {
      migrated.trees += trees;
      migrated.interventions += interventions;
    }

    const t = byType.get(row.type) ?? { trees: 0, interventions: 0 };
    t.trees += trees;
    t.interventions += interventions;
    byType.set(row.type, t);

    const p = projects.get(row.projectUid) ?? {
      uid: row.projectUid,
      name: row.projectName,
      trees: 0,
      interventions: 0,
      lastRegisteredAt: null,
    };
    p.trees += trees;
    p.interventions += interventions;
    p.lastRegisteredAt = later(p.lastRegisteredAt, at);
    projects.set(row.projectUid, p);
  }

  // Most trees first; ties broken by name so the order is stable.
  const byTrees = <T extends TreeCount>(nameOf: (x: T) => string) => (a: T, b: T) =>
    b.trees - a.trees || b.interventions - a.interventions || nameOf(a).localeCompare(nameOf(b));

  return {
    totals: { ...totals, projects: projects.size, lastRegisteredAt },
    migrated,
    byType: [...byType.entries()]
      .map(([type, c]) => ({ type, ...c }))
      .sort(byTrees((x) => x.type)),
    projects: [...projects.values()].sort(byTrees((x) => x.name)),
  };
}
