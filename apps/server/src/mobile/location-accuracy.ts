/**
 * The phone's location accuracy for a tree, for the `tree.accuracy` column.
 *
 * The app sends it inside `metadata.app.locationAccuracy` rather than as a
 * field of its own. The planned-tree endpoint validates with
 * forbidNonWhitelisted, so a new top-level field would have been a 400 from
 * every server deployed before this one, and the app quarantines a record on
 * any 4xx. Metadata is accepted everywhere, so old servers simply store it.
 *
 * Metres, the phone's own estimate (about a two-in-three radius). The value is
 * client-supplied, so it is held to what the column can store
 * (decimal(6, 2), and the `accuracy_positive` check) and anything else is
 * treated as unknown rather than failing the whole sync. Zero is unknown too:
 * older app builds wrote 0 when they had no reading at all.
 */
const MAX_ACCURACY_M = 9999.99;
// Anything that would round to 0.00 in the column reads as a perfect fix.
const MIN_ACCURACY_M = 0.01;

export const toAccuracyColumn = (value: unknown): string | null => {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < MIN_ACCURACY_M || n > MAX_ACCURACY_M) return null;
  return n.toFixed(2);
};

export const readTreeLocationAccuracy = (metadata: unknown): string | null => {
  if (!metadata || typeof metadata !== 'object') return null;
  const app = (metadata as { app?: unknown }).app;
  if (!app || typeof app !== 'object') return null;
  return toAccuracyColumn((app as { locationAccuracy?: unknown }).locationAccuracy);
};
