import type { WorkspaceSettings } from './types';
import { normalizeApprovalSettings } from './types';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The entries of `after` that differ from `before`. */
function changedEntries<T extends object>(before: T, after: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(after).filter(([key, value]) => !same(value, before[key as keyof T])),
  ) as Partial<T>;
}

/**
 * The part of the workspace settings a person really changed, or null when
 * nothing did. Approval changes are pushed to every project of the workspace,
 * so a save must never repeat values nobody touched.
 */
export function changedWorkspaceSettings(
  before: WorkspaceSettings,
  after: WorkspaceSettings,
): Record<string, unknown> | null {
  const changes: Record<string, unknown> = changedEntries(before, after);
  // The two nested groups are compared field by field below.
  delete changes.notifications;
  delete changes.approvalSettings;

  const notifications = changedEntries(before.notifications, after.notifications);
  if (Object.keys(notifications).length > 0) changes.notifications = notifications;

  const from = normalizeApprovalSettings(before.approvalSettings);
  const to = normalizeApprovalSettings(after.approvalSettings);
  const sources = changedEntries(from.sources, to.sources);
  const siteChanged = from.siteApprovalRequired !== to.siteApprovalRequired;
  if (siteChanged || Object.keys(sources).length > 0) {
    changes.approvalSettings = {
      ...(Object.keys(sources).length > 0 && { sources }),
      ...(siteChanged && { siteApprovalRequired: to.siteApprovalRequired }),
    };
  }

  return Object.keys(changes).length > 0 ? changes : null;
}
