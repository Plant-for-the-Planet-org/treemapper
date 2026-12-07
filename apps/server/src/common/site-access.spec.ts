import { ForbiddenException } from '@nestjs/common';
import { PgDialect } from 'drizzle-orm/pg-core';
import {
  assertSiteAccess,
  canAccessSite,
  interventionSiteReadFilter,
  siteReadFilter,
} from './site-access';

const member = (siteAccess: string, restrictedSites: string[] = []) => ({
  role: 'contributor',
  siteAccess,
  restrictedSites,
});

describe('site access', () => {
  it('never limits owners, admins or a workspace admin', () => {
    for (const m of [
      { role: 'owner', siteAccess: 'deny_all' },
      { role: 'admin', siteAccess: 'deny_all' },
      { role: 'contributor', siteAccess: 'deny_all', viaWorkspaceAdmin: true },
    ]) {
      expect(canAccessSite(m, 'site_a', 'write')).toBe(true);
      expect(interventionSiteReadFilter(m)).toBeUndefined();
      expect(siteReadFilter(m)).toBeUndefined();
    }
  });

  it('all_sites reads and writes everywhere', () => {
    const m = member('all_sites');
    expect(canAccessSite(m, 'site_a', 'write')).toBe(true);
    expect(canAccessSite(m, null, 'read')).toBe(true);
    expect(interventionSiteReadFilter(m)).toBeUndefined();
  });

  it('read_only reads everything and writes nothing', () => {
    const m = member('read_only');
    expect(canAccessSite(m, 'site_a', 'read')).toBe(true);
    expect(canAccessSite(m, 'site_a', 'write')).toBe(false);
    expect(canAccessSite(m, null, 'write')).toBe(false);
  });

  it('limited_access only touches its own sites, and may add unsited records', () => {
    const m = member('limited_access', ['site_a']);
    expect(canAccessSite(m, 'site_a', 'write')).toBe(true);
    expect(canAccessSite(m, 'site_b', 'read')).toBe(false);
    expect(canAccessSite(m, null, 'read')).toBe(false);
    expect(canAccessSite(m, null, 'write')).toBe(true);
  });

  it('deny_all touches nothing', () => {
    const m = member('deny_all');
    expect(canAccessSite(m, 'site_a', 'read')).toBe(false);
    expect(canAccessSite(m, null, 'write')).toBe(false);
    expect(() => assertSiteAccess(m, 'site_a', 'read')).toThrow(ForbiddenException);
  });

  it('builds a bound list for limited members, and false when empty', () => {
    const dialect = new PgDialect();
    const limited = dialect.sqlToQuery(interventionSiteReadFilter(member('limited_access', ['a', 'b']))!);
    expect(limited.params).toEqual(['a', 'b']);
    expect(limited.sql).toContain('in (select');
    expect(dialect.sqlToQuery(interventionSiteReadFilter(member('limited_access', []))!).sql).toBe('false');
    expect(dialect.sqlToQuery(siteReadFilter(member('deny_all'))!).sql).toBe('false');
  });
});
