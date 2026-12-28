/** What a reminder says and when it may go out. No database, no clock. */

/** Local hours in which reminders go out. More than one, so a restart at eight loses nothing. */
const FIRST_HOUR = 8;
const LAST_HOUR = 11;

/**
 * Trees are announced once each, but in a project that plants every day some
 * tree becomes due every day. So one person hears about one project at most
 * once a week, and trees that became due in between are announced together. A
 * little under seven days, so the reminder does not move to a later hour.
 */
export const MIN_GAP_MS = 6.5 * 24 * 60 * 60 * 1000;

export function localHour(at: Date, timeZone: string | null | undefined): number {
  const hourIn = (tz: string) =>
    Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(at));
  try {
    return hourIn(timeZone || 'UTC');
  } catch {
    // The phone names its own time zone, so it can be one we do not know.
    return hourIn('UTC');
  }
}

export function mayRemind(at: Date, timeZone: string | null | undefined, lastSentAt: Date | null): boolean {
  if (lastSentAt && at.getTime() - lastSentAt.getTime() < MIN_GAP_MS) return false;
  const hour = localHour(at, timeZone);
  return hour >= FIRST_HOUR && hour <= LAST_HOUR;
}

interface Words {
  title: string;
  /** `where` is the project, or "site (project)". */
  body: (count: string, one: boolean, where: string) => string;
}

const WORDS: Record<string, Words> = {
  en: {
    title: 'Time to measure trees again',
    body: (n, one, where) => `${n} ${one ? 'tree is' : 'trees are'} due in ${where}.`,
  },
  de: {
    title: 'Zeit, Bäume neu zu messen',
    body: (n, one, where) => `${n} ${one ? 'Baum ist' : 'Bäume sind'} fällig in ${where}.`,
  },
  es: {
    title: 'Es hora de volver a medir árboles',
    body: (n, one, where) => `${n} ${one ? 'árbol pendiente' : 'árboles pendientes'} de medir en ${where}.`,
  },
  fr: {
    title: 'Il est temps de remesurer des arbres',
    body: (n, one, where) => `${n} ${one ? 'arbre est' : 'arbres sont'} à remesurer dans ${where}.`,
  },
  pt: {
    title: 'Hora de medir as árvores de novo',
    body: (n, one, where) =>
      `${n} ${one ? 'árvore precisa ser medida' : 'árvores precisam ser medidas'} de novo em ${where}.`,
  },
};

export interface DueSite {
  /** Null for trees outside every site. */
  siteUid: string | null;
  siteName: string | null;
  /** All trees that are due, and those of them not announced yet. */
  due: number;
  fresh: number;
  duePlotTrees: number;
}

/**
 * What one member got access to since their last reminder: some sites, or
 * everything. Trees there can have become due long before, so by date alone
 * they would never count as new for this person.
 */
export type Opened = Set<string> | 'all';

export function withOpened(sites: DueSite[], opened: Opened | undefined): DueSite[] {
  if (!opened) return sites;
  return sites.map((s) =>
    opened === 'all' || (s.siteUid !== null && opened.has(s.siteUid)) ? { ...s, fresh: s.due } : s,
  );
}

/**
 * The reminder for one person, or null when there is nothing new to say. The
 * number is every due tree, not only the new ones, so it matches the map.
 */
export function buildReminder(locale: string | null | undefined, projectName: string, sites: DueSite[]) {
  const fresh = sites.reduce((sum, s) => sum + s.fresh, 0);
  if (fresh === 0) return null;
  const withDue = sites.filter((s) => s.due > 0);
  const due = withDue.reduce((sum, s) => sum + s.due, 0);
  const plotTrees = withDue.reduce((sum, s) => sum + s.duePlotTrees, 0);

  const language = (locale ?? '').slice(0, 2).toLowerCase();
  const known = language in WORDS ? language : 'en';
  const words = WORDS[known];
  const where =
    withDue.length === 1 && withDue[0].siteName ? `${withDue[0].siteName} (${projectName})` : projectName;
  return {
    title: words.title,
    message: words.body(due.toLocaleString(known), due === 1, where),
    /** The map shows no plot trees, so a reminder about those alone opens the plots. */
    target: plotTrees === due ? ('plots' as const) : ('map' as const),
  };
}
