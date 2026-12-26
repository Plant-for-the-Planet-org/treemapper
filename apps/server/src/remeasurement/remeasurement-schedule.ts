/**
 * The remeasurement schedule of a project: how often its trees are measured
 * again, and whether people are reminded.
 *
 * Stored in `project.metadata.remeasurement`. Nothing is written on the trees:
 * a tree is due when its last visit (or its planting date) plus the frequency
 * has passed, worked out when it is read. So a new frequency counts at once,
 * and a visit by anyone clears the tree for everyone.
 *
 * The old `project.revision_periodicity` column is not read. Nothing ever used
 * it, and most of its values ("default", "low") are not a frequency.
 */

/** The frequencies people can pick, in months. */
export const REMEASUREMENT_MONTHS = [1, 3, 6, 12, 24] as const;

/** A site that is never due. Only a site can be set to this. */
export const NEVER = 0;

export const DEFAULT_MONTHS = 12;

export interface SiteSchedule {
  /** Null follows the project. */
  everyMonths: number | null;
  /** When this site last got a shorter interval. See `becameDueSince`. */
  since: string | null;
}

export interface RemeasurementSettings {
  /** Off until an owner or admin turns it on. */
  enabled: boolean;
  enabledAt: string | null;
  everyMonths: number;
  since: string | null;
  sites: Record<string, SiteSchedule>;
}

export interface RemeasurementChanges {
  enabled?: boolean;
  everyMonths?: number;
  sites?: { uid: string; everyMonths: number | null }[];
}

const isMonths = (value: unknown): value is number =>
  (REMEASUREMENT_MONTHS as readonly unknown[]).includes(value);

const asDate = (value: unknown): string | null =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;

/** Reads what is stored, and falls back field by field. */
export function resolveSettings(metadata: unknown): RemeasurementSettings {
  const stored = (metadata as any)?.remeasurement ?? {};
  const sites: Record<string, SiteSchedule> = {};
  for (const [uid, value] of Object.entries<any>(stored.sites ?? {})) {
    const months = value?.everyMonths;
    sites[uid] = {
      everyMonths: isMonths(months) || months === NEVER ? months : null,
      since: asDate(value?.since),
    };
  }
  return {
    enabled: stored.enabled === true,
    enabledAt: asDate(stored.enabledAt),
    everyMonths: isMonths(stored.everyMonths) ? stored.everyMonths : DEFAULT_MONTHS,
    since: asDate(stored.since),
    sites,
  };
}

const monthsOf = (settings: RemeasurementSettings, siteUid: string) =>
  settings.sites[siteUid]?.everyMonths ?? settings.everyMonths;

// "Never" is the longest interval there is.
const length = (months: number) => (months === NEVER ? Infinity : months);

export function applyChanges(
  current: RemeasurementSettings,
  changes: RemeasurementChanges,
  now: Date,
): RemeasurementSettings {
  const at = now.toISOString();
  const next: RemeasurementSettings = { ...current, sites: { ...current.sites } };

  if (changes.enabled !== undefined) {
    if (changes.enabled && !current.enabled) next.enabledAt = at;
    next.enabled = changes.enabled;
  }
  if (changes.everyMonths !== undefined) {
    if (changes.everyMonths < current.everyMonths) next.since = at;
    next.everyMonths = changes.everyMonths;
  }
  for (const { uid, everyMonths } of changes.sites ?? []) {
    const shorter =
      length(everyMonths ?? next.everyMonths) < length(monthsOf(current, uid));
    const since = shorter ? at : (current.sites[uid]?.since ?? null);
    if (everyMonths === null && since === null) delete next.sites[uid];
    else next.sites[uid] = { everyMonths, since };
  }
  return next;
}

const latest = (...dates: (string | null | undefined)[]): string | null =>
  dates.reduce<string | null>(
    (max, d) => (d && (!max || Date.parse(d) > Date.parse(max)) ? d : max),
    null,
  );

export interface EffectiveSchedule {
  months: number;
  /**
   * A tree can become due because the schedule changed, not because time
   * passed. Its due date then lies in the past, before the last reminder, and
   * by that date alone it would never be announced. So a tree counts as newly
   * due from its due date or from this moment, whichever is later.
   */
  since: string | null;
}

/** What holds for trees without a site, and for sites without their own entry. */
export const projectSchedule = (s: RemeasurementSettings): EffectiveSchedule => ({
  months: s.everyMonths,
  since: latest(s.enabledAt, s.since),
});

/** What holds for every site that has an entry. */
export const siteSchedules = (
  s: RemeasurementSettings,
): (EffectiveSchedule & { site_uid: string })[] =>
  Object.entries(s.sites).map(([site_uid, own]) => ({
    site_uid,
    months: own.everyMonths ?? s.everyMonths,
    since: latest(s.enabledAt, own.since, own.everyMonths === null ? s.since : null),
  }));
