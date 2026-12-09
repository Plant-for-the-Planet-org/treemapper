import { ForbiddenException } from '@nestjs/common';
import { SQL, inArray, sql } from 'drizzle-orm';
import { intervention, site } from '../database/schema';

/**
 * Per-site limits on a project member (project_member.siteAccess).
 *
 * | siteAccess       | read                 | write                          |
 * |------------------|----------------------|--------------------------------|
 * | all_sites        | every site           | every site                     |
 * | read_only        | every site           | nothing                        |
 * | limited_access   | restrictedSites only | restrictedSites, or no site    |
 * | deny_all         | nothing              | nothing                        |
 *
 * Owners and admins (including a workspace admin let in by the guard) are
 * never limited. A record with no site is readable by all_sites and
 * read_only members only; a limited member may still create one, since a
 * new record outside every site exposes nothing.
 *
 * Until this file, only the site list and some mobile reads applied these
 * rules, so a deny_all member could read every intervention and a
 * read_only member could write. Every project route open to contributors
 * or observers that touches site-bound data must go through here.
 */
export interface SiteAccessMembership {
  role: string;
  siteAccess?: string | null;
  restrictedSites?: string[] | null;
  viaWorkspaceAdmin?: boolean;
}

export type SiteAccessMode = 'read' | 'write';

export function hasFullSiteAccess(m: SiteAccessMembership): boolean {
  return m.role === 'owner' || m.role === 'admin' || m.viaWorkspaceAdmin === true;
}

const accessOf = (m: SiteAccessMembership) => m.siteAccess ?? 'all_sites';

export function canAccessSite(
  m: SiteAccessMembership,
  siteUid: string | null | undefined,
  mode: SiteAccessMode,
): boolean {
  if (hasFullSiteAccess(m)) return true;
  const restricted = m.restrictedSites ?? [];
  switch (accessOf(m)) {
    case 'all_sites':
      return true;
    case 'read_only':
      return mode === 'read';
    case 'limited_access':
      if (!siteUid) return mode === 'write';
      return restricted.includes(siteUid);
    case 'deny_all':
    default:
      return false;
  }
}

export function assertSiteAccess(
  m: SiteAccessMembership,
  siteUid: string | null | undefined,
  mode: SiteAccessMode,
): void {
  if (canAccessSite(m, siteUid, mode)) return;
  throw new ForbiddenException({
    message:
      mode === 'write'
        ? 'You do not have permission to add or change data on this site.'
        : 'You do not have access to this site.',
    code: 'site_access_denied',
  });
}

/**
 * Condition on `intervention.site_id` that keeps only the interventions this
 * member may read. Undefined means no limit; drizzle's and() skips it.
 */
export function interventionSiteReadFilter(m: SiteAccessMembership): SQL | undefined {
  if (hasFullSiteAccess(m)) return undefined;
  switch (accessOf(m)) {
    case 'all_sites':
    case 'read_only':
      return undefined;
    case 'limited_access': {
      const restricted = m.restrictedSites ?? [];
      if (!restricted.length) return sql`false`;
      return sql`${intervention.siteId} in (select ${site.id} from ${site} where ${inArray(site.uid, restricted)})`;
    }
    case 'deny_all':
    default:
      return sql`false`;
  }
}

/** Same rule on the site table itself. */
export function siteReadFilter(m: SiteAccessMembership): SQL | undefined {
  if (hasFullSiteAccess(m)) return undefined;
  switch (accessOf(m)) {
    case 'all_sites':
    case 'read_only':
      return undefined;
    case 'limited_access': {
      const restricted = m.restrictedSites ?? [];
      return restricted.length ? inArray(site.uid, restricted) : sql`false`;
    }
    case 'deny_all':
    default:
      return sql`false`;
  }
}
