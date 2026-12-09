import { randomInt } from 'crypto';
import { inArray } from 'drizzle-orm';
import { PgDatabase } from 'drizzle-orm/pg-core';
import { intervention, tree } from '../database/schema';

const HID_CHARACTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * A short human id: 6 characters from a 32-letter alphabet, so 2^30 values.
 *
 * That space is small enough that a large table plus a large batch can hit an
 * id already in use, and `hid` is unique on both tables, so a clash fails the
 * whole insert. Paths that create many rows at once should take their ids from
 * `generateUniqueHids`, which checks them first.
 */
export function generateParentHID(length = 6) {
  let result = '';
  for (let i = 0; i < length; i++) {
    result += HID_CHARACTERS[randomInt(HID_CHARACTERS.length)];
  }
  return result;
}

const LOOKUP_CHUNK = 1000;
const MAX_ROUNDS = 5;

/**
 * `count` distinct HIDs that are not in use in the given table right now.
 *
 * Candidates are checked against the table in chunks and any that are taken
 * are drawn again. A concurrent insert can still take one between this check
 * and the caller's insert, but that window is a single request long rather
 * than the lifetime of the table, so a clash goes from "expected at scale" to
 * vanishingly rare.
 */
export async function generateUniqueHids(
  db: Pick<PgDatabase<any, any, any>, 'select'>,
  table: 'intervention' | 'tree',
  count: number,
): Promise<string[]> {
  const target = table === 'tree' ? tree : intervention;
  const chosen = new Set<string>();

  for (let round = 0; round < MAX_ROUNDS && chosen.size < count; round++) {
    const candidates = new Set<string>();
    while (candidates.size < count - chosen.size) {
      const hid = generateParentHID();
      if (!chosen.has(hid)) candidates.add(hid);
    }

    const list = [...candidates];
    const taken = new Set<string>();
    for (let i = 0; i < list.length; i += LOOKUP_CHUNK) {
      const chunk = list.slice(i, i + LOOKUP_CHUNK);
      const rows = await db
        .select({ hid: target.hid })
        .from(target)
        .where(inArray(target.hid, chunk));
      for (const row of rows) taken.add(row.hid);
    }
    for (const hid of list) {
      if (!taken.has(hid)) chosen.add(hid);
    }
  }

  if (chosen.size < count) {
    throw new Error(`Could not allocate ${count} unique ${table} ids`);
  }
  return [...chosen];
}
