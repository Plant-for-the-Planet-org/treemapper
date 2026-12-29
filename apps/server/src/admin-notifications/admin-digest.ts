/*
 * Pure half of the admin activity emails: no DI, no database, no clock.
 * admin-notifications.service.ts reads the rows and sends; windows, the env
 * parsing and the wording live here so they can be tested.
 */

// ── Scan windows ─────────────────────────────────────────────────────────────

/**
 * End of the newest window that is safe to scan at `now`.
 *
 * Windows are aligned to the epoch (10:00, 10:10, 10:20 ...), so a process
 * that restarts knows which windows the old one already sent without storing
 * anything. A window is only scanned `lagMs` after it closes: a row's
 * created_at is the start of its transaction, so a long write (a bulk upload)
 * that commits after the boundary still lands in the window it belongs to.
 */
export function windowEndAt(now: number, intervalMs: number, lagMs: number): number {
  return Math.floor((now - lagMs) / intervalMs) * intervalMs;
}

/** When to scan the window that ends `intervalMs` after `windowEnd`. */
export function nextRunAt(windowEnd: number, intervalMs: number, lagMs: number): number {
  return windowEnd + intervalMs + lagMs;
}

// ── Config ───────────────────────────────────────────────────────────────────

const EMAIL_SHAPE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/**
 * Parses ADMIN_NOTIFICATION_EMAILS: addresses split by commas, semicolons or
 * whitespace. Lower-cased and de-duplicated. Anything that is not shaped like
 * an address is returned in `invalid` so the service can log it.
 */
export function parseRecipients(raw: string | undefined | null): { valid: string[]; invalid: string[] } {
  const valid = new Set<string>();
  const invalid: string[] = [];
  for (const part of (raw ?? '').split(/[\s,;]+/)) {
    const v = part.trim().toLowerCase();
    if (!v) continue;
    if (EMAIL_SHAPE.test(v)) valid.add(v);
    else invalid.push(part.trim());
  }
  return { valid: [...valid], invalid };
}

// ── Activity rows ────────────────────────────────────────────────────────────

/** What waits on one project's approval board. */
export interface PendingApprovals {
  workspaceUid: string;
  workspaceName: string;
  projectUid: string;
  projectName: string;
  interventions: number;
  sites: number;
}

export interface SpeciesRequestEvent {
  workspaceUid: string | null;
  workspaceName: string | null;
  projectName: string | null;
  actorName: string | null;
  scientificName: string;
  commonName: string | null;
}

export interface DomainEvent {
  workspaceUid: string;
  workspaceName: string;
  projectName: string;
  actorName: string | null;
  domain: string;
}

export interface ProjectCreatedEvent {
  workspaceName: string;
  projectUid: string;
  projectName: string;
  actorName: string | null;
}

export interface Activity {
  /** Interventions and sites waiting for approval. Platform workspace only. */
  approvals: PendingApprovals[];
  /** Any workspace. */
  species: SpeciesRequestEvent[];
  /** Any workspace. */
  domains: DomainEvent[];
  /** Platform workspace only. */
  projects: ProjectCreatedEvent[];
}

export function isEmpty(a: Activity): boolean {
  return a.approvals.length === 0 && a.species.length === 0 && a.domains.length === 0 && a.projects.length === 0;
}

// ── Wording ──────────────────────────────────────────────────────────────────

/** Longest list shown per section; the rest becomes "And 12 more." */
export const MAX_ITEMS_PER_SECTION = 20;

export interface EmailItem {
  title: string;
  detail: string;
  url: string | null;
}

export interface EmailSection {
  title: string;
  linkText: string;
  items: EmailItem[];
  more: string | null;
}

export interface RenderedEmail {
  subject: string;
  context: {
    preheader: string;
    heading: string;
    intro: string;
    sections: EmailSection[];
  };
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function who(name: string | null): string {
  return name && name.trim() ? name.trim() : 'Someone';
}

function section(title: string, linkText: string, items: EmailItem[]): EmailSection {
  const shown = items.slice(0, MAX_ITEMS_PER_SECTION);
  const hidden = items.length - shown.length;
  return { title, linkText, items: shown, more: hidden > 0 ? `And ${hidden} more.` : null };
}

export function activitySubject(a: Activity): string {
  const interventions = a.approvals.reduce((n, p) => n + p.interventions, 0);
  const sites = a.approvals.reduce((n, p) => n + p.sites, 0);
  const kinds = [interventions + sites > 0, a.species.length > 0, a.domains.length > 0, a.projects.length > 0].filter(
    Boolean,
  ).length;

  if (kinds > 1) return 'New requests to review in TreeMapper';
  if (interventions > 0 && sites > 0) return 'New interventions and sites waiting for approval';
  if (interventions > 0) return `${plural(interventions, 'intervention', 'interventions')} waiting for approval`;
  if (sites > 0) return `${plural(sites, 'site', 'sites')} waiting for approval`;
  if (a.species.length === 1) return 'New species request';
  if (a.species.length > 1) return `${a.species.length} new species requests`;
  if (a.domains.length === 1) return 'New email domain to approve';
  if (a.domains.length > 1) return `${a.domains.length} new email domains to approve`;
  if (a.projects.length === 1) return 'New project in the platform workspace';
  return `${a.projects.length} new projects in the platform workspace`;
}

/**
 * Scheme and host of DASHBOARD_URL, with any path dropped. The invite email
 * appends a query string to DASHBOARD_URL, so deployments set it to the
 * `/dashboard` page; but every page linked here (`/project/...`,
 * `/workspace/...`) lives at the site root, and `/dashboard/project/<uid>/...`
 * is a 404. Empty when the value is missing or not a URL.
 */
export function linkOrigin(dashboardUrl: string): string {
  const raw = (dashboardUrl ?? '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : '';
  } catch {
    return '';
  }
}

/**
 * Subject and template context. Links are built only when a dashboard URL is
 * known; a relative link in an email goes nowhere.
 */
export function renderActivity(a: Activity, dashboardUrl: string): RenderedEmail {
  const base = linkOrigin(dashboardUrl);
  const link = (path: string) => (base ? `${base}${path}` : null);
  const projectLink = (uid: string, page: string) => link(`/project/${encodeURIComponent(uid)}/${page}`);
  const workspaceLink = (uid: string | null, page: string) =>
    uid ? link(`/workspace/${encodeURIComponent(uid)}/${page}`) : null;

  const sections: EmailSection[] = [];

  if (a.approvals.length > 0) {
    const total = (p: PendingApprovals) => p.interventions + p.sites;
    const rows = a.approvals
      .filter((p) => total(p) > 0)
      .sort((x, y) => total(y) - total(x) || x.projectName.localeCompare(y.projectName));
    sections.push(
      section(
        'Waiting for approval',
        'Review',
        rows.map((p) => {
          const parts: string[] = [];
          if (p.interventions > 0) parts.push(plural(p.interventions, 'intervention', 'interventions'));
          if (p.sites > 0) parts.push(plural(p.sites, 'site', 'sites'));
          return {
            title: p.projectName,
            detail: `${parts.join(' and ')} on the approval board`,
            // The workspace board, not the project page: the project link
            // landed admins on the overview instead of the approvals.
            url: workspaceLink(p.workspaceUid, 'approvals'),
          };
        }),
      ),
    );
  }

  if (a.species.length > 0) {
    sections.push(
      section(
        'Species requests',
        'Review',
        a.species.map((s) => {
          const where = [s.projectName, s.workspaceName].filter(Boolean).join(', ');
          return {
            title: s.commonName ? `${s.scientificName} (${s.commonName})` : s.scientificName,
            detail: where ? `${who(s.actorName)} asked for it in ${where}` : `${who(s.actorName)} asked for it`,
            url: workspaceLink(s.workspaceUid, 'species'),
          };
        }),
      ),
    );
  }

  if (a.domains.length > 0) {
    sections.push(
      section(
        'Email domains to approve',
        'Review',
        a.domains.map((d) => ({
          title: d.domain,
          detail: `${who(d.actorName)} added it to ${d.projectName}, ${d.workspaceName}`,
          url: workspaceLink(d.workspaceUid, 'domains'),
        })),
      ),
    );
  }

  if (a.projects.length > 0) {
    sections.push(
      section(
        'New projects in the platform workspace',
        'Open',
        a.projects.map((p) => ({
          title: p.projectName,
          detail: `Created by ${who(p.actorName)}`,
          url: projectLink(p.projectUid, 'overview'),
        })),
      ),
    );
  }

  const subject = activitySubject(a);
  return {
    subject,
    context: {
      preheader: subject,
      heading: subject,
      intro: 'Here is what is new since our last email.',
      sections,
    },
  };
}
