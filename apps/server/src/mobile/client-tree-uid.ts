import { createHash } from 'crypto';

/**
 * The uid of a tree the phone sent with its own id, always the same for the
 * same tree.
 *
 * A sample tree is a `tree` row with no column for the phone's id, so a repeat
 * could not be told from a new tree. Making the uid from the phone's id lets
 * the unique index on `tree.uid` do it: the second insert finds the first one.
 * The parent is part of it, so an id can only ever meet itself.
 *
 * Same shape as generateUid('tree'). Changing the recipe would make a tree
 * whose answer got lost before the change upload once more.
 */
export function clientTreeUid(interventionUid: string, clientId: unknown): string | null {
  if (typeof clientId !== 'string' || !clientId) return null;
  const hash = createHash('sha256').update(`${interventionUid}:${clientId}`).digest('hex');
  return `tree_${hash.slice(0, 24)}`;
}
