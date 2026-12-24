import { eq, sql } from 'drizzle-orm';
import { tree, treeRecord, treeStatusEnum } from '../../database/schema';

export type TreeStatus = (typeof treeStatusEnum.enumValues)[number];

/** What one visit to a tree found. Null means it says nothing about that value. */
export interface TreeVisit {
  recordedAt: Date;
  height: number | null;
  width: number | null;
  image: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Which values of a visit belong on the tree itself. A phone can send a visit
 * weeks later, so an older one may arrive after a newer one. It always stays in
 * the history, but on the tree it only fills in what no newer visit found.
 *
 * For trees outside a plot the app sends the day alone, which reads as midnight.
 * The hour is unknown then, so nothing on that same day counts as newer.
 */
export function newestValues(visit: TreeVisit, known: TreeVisit[]) {
  const at = visit.recordedAt.getTime();
  const until = at % DAY_MS === 0 ? at + DAY_MS - 1 : at;
  const newer = known.filter((other) => other.recordedAt.getTime() > until);
  const isNewest = (key: 'height' | 'width' | 'image') =>
    visit[key] !== null && newer.every((other) => other[key] === null);
  return {
    height: isNewest('height'),
    width: isNewest('width'),
    image: isNewest('image'),
    // Whatever a newer visit was about, that person saw the tree later.
    status: newer.length === 0,
  };
}

/**
 * When a visit was. Never later than now: a phone clock can run ahead, and in
 * Manila at seven in the morning the phone's day is already tomorrow for us.
 */
export function visitDate(date: string | Date | undefined | null, now: Date): Date {
  const visited = date ? new Date(date) : now;
  return visited > now ? now : visited;
}

/**
 * The date of a new tree's first record, capped the same way but by the database
 * itself. Its clock stands still from the moment a transaction begins, so a
 * `new Date()` taken inside one is already too late and the row is refused.
 */
export const cappedAtNow = (date: Date) => sql`LEAST(${date.toISOString()}::timestamptz, now())`;

/** For `last_measurement_date`: a late visit must not move it back. */
export const latestVisit = (recordedAt: Date) =>
  sql`GREATEST(${tree.lastMeasurementDate}, ${recordedAt.toISOString()}::timestamptz)`;

/**
 * Locks the tree until the transaction ends and reads its history. Two phones
 * that sync at the same moment are then judged one after the other.
 *
 * `now` is the clock of the database, because its checks refuse a date later
 * than that, even by a millisecond.
 */
export async function lockTreeHistory(tx: any, treeId: number) {
  const [row] = await tx
    .select({
      status: tree.status,
      now: sql<number>`floor(extract(epoch from now()) * 1000)`.mapWith(Number),
    })
    .from(tree)
    .where(eq(tree.id, treeId))
    .for('update');

  const records: (TreeVisit & { recordType: string; deletedAt: Date | null; clientId: string | null })[] = await tx
    .select({
      recordType: treeRecord.recordType,
      recordedAt: treeRecord.recordedAt,
      height: treeRecord.height,
      width: treeRecord.width,
      image: treeRecord.image,
      deletedAt: treeRecord.deletedAt,
      clientId: sql<string | null>`${treeRecord.metadata}->>'clientId'`,
    })
    .from(treeRecord)
    .where(eq(treeRecord.treeId, treeId));

  return {
    status: row.status as TreeStatus,
    now: new Date(row.now),
    // A planting row is no visit, and its date is often the day of the upload.
    visits: records.filter((r) => !r.deletedAt && r.recordType !== 'planting') as TreeVisit[],
    // The phone's own ids of everything saved before, deleted rows included.
    clientIds: new Set(records.map((r) => r.clientId).filter((id): id is string => !!id)),
  };
}
