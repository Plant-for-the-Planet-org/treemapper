import { SQL, and, eq, isNull, or, sql } from 'drizzle-orm';
import {
  APPROVAL_GATED_SOURCES,
  ApprovalGatedSource,
  DEFAULT_PROJECT_APPROVAL_SETTINGS,
  ProjectApprovalSettings,
  intervention,
  site,
} from '../database/schema';

/**
 * Minimal shape of a project needed to evaluate approval rules. Select these
 * two columns wherever you create an intervention or site.
 */
export type ApprovalProject = {
  approvalBoardEnabled: boolean | null;
  approvalSettings: ProjectApprovalSettings | null;
};

/**
 * Returns the project's approval settings, filling any missing fields with
 * defaults so callers never deal with partial/legacy rows.
 */
export function resolveApprovalSettings(
  project: Pick<ApprovalProject, 'approvalSettings'> | null | undefined,
): ProjectApprovalSettings {
  const stored = project?.approvalSettings;
  return {
    sources: {
      ...DEFAULT_PROJECT_APPROVAL_SETTINGS.sources,
      ...(stored?.sources ?? {}),
    },
    siteApprovalRequired:
      stored?.siteApprovalRequired ??
      DEFAULT_PROJECT_APPROVAL_SETTINGS.siteApprovalRequired,
  };
}

/**
 * The approval settings that differ between two versions, or null when they
 * mean the same. Missing fields count as their defaults, so filling in a
 * default is not a change.
 */
export function diffApprovalSettings(
  before: ProjectApprovalSettings | null | undefined,
  after: ProjectApprovalSettings | null | undefined,
): { sources: Partial<ProjectApprovalSettings['sources']>; siteApprovalRequired?: boolean } | null {
  const from = resolveApprovalSettings({ approvalSettings: before ?? null });
  const to = resolveApprovalSettings({ approvalSettings: after ?? null });

  const sources: Partial<ProjectApprovalSettings['sources']> = {};
  for (const source of APPROVAL_GATED_SOURCES) {
    if (from.sources[source] !== to.sources[source]) sources[source] = to.sources[source];
  }
  const siteChanged = from.siteApprovalRequired !== to.siteApprovalRequired;
  if (!siteChanged && Object.keys(sources).length === 0) return null;
  return { sources, ...(siteChanged && { siteApprovalRequired: to.siteApprovalRequired }) };
}

/**
 * Whether an intervention from `source` must go through the approval board
 * before it is published. The master switch (approvalBoardEnabled) gates
 * everything; per-source toggles refine it. Sources not in the gated set
 * (e.g. 'migration') always return false.
 */
export function interventionRequiresApproval(
  project: ApprovalProject | null | undefined,
  source: ApprovalGatedSource,
): boolean {
  if (!project?.approvalBoardEnabled) return false;
  const settings = resolveApprovalSettings(project);
  return settings.sources[source] ?? true;
}

/**
 * Whether a newly created site must go through the approval board before it is
 * published. Sites are gated by a single toggle, not per-source.
 */
export function siteRequiresApproval(
  project: ApprovalProject | null | undefined,
): boolean {
  if (!project?.approvalBoardEnabled) return false;
  return resolveApprovalSettings(project).siteApprovalRequired;
}

/**
 * Drizzle condition that keeps only interventions safe to publish on the
 * Overview map/stats and external APIs: never gated (reviewStatus IS NULL) or
 * explicitly approved. Pending/in_review/rejected are hidden.
 */
export function publishedInterventionFilter(): SQL | undefined {
  return or(
    isNull(intervention.reviewStatus),
    eq(intervention.reviewStatus, 'approved'),
  );
}

/**
 * Published, and actually done: planned interventions (status 'planning')
 * are left out. Use this for anything that counts or publishes work, such as
 * KPIs and the Impact Page. A plan is an intention, so it
 * must not add trees to a total. The team's own project map still uses
 * publishedInterventionFilter so planners can see their plans.
 */
export function countedInterventionFilter(): SQL | undefined {
  return and(
    publishedInterventionFilter(),
    sql`${intervention.status} IS DISTINCT FROM 'planning'`,
  );
}

/**
 * Same null-or-approved rule for sites.
 */
export function publishedSiteFilter(): SQL | undefined {
  return or(isNull(site.reviewStatus), eq(site.reviewStatus, 'approved'));
}
