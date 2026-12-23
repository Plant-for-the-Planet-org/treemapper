/**
 * Lines up GPS time with the phone's clock.
 *
 * On Android a fix is stamped with satellite time, while a patrol starts and
 * ends on the phone's own clock. A phone whose clock is wrong (no signal for
 * weeks, or set by hand) used to lose its whole route: fixes "from before the
 * patrol started" were dropped here, and fixes "from after it ended" were
 * dropped by the server. So when the two clocks clearly disagree, a batch is
 * moved so that its newest fix is now.
 *
 * Kept free of imports so it can be run outside the app.
 */

/** Batches arrive up to a minute or so late. Less than this is not a wrong clock. */
const MIN_CLOCK_GAP_MS = 2 * 60_000

export interface FixClock {
  /** Newest time of the last batch that looked too old, or null. */
  behind: number | null
}

/**
 * The ms to add to every fix time in a batch: 0 when the clocks agree, null
 * when the batch should be dropped.
 *
 * `newest` is the newest fix time in the batch, `floor` the latest time the
 * patrol already has (its last point, or its start).
 */
export const clockShift = (clock: FixClock, newest: number, floor: number, now: number): number | null => {
  // A fix cannot come from the future, so the phone's clock is behind.
  if (newest - now > MIN_CLOCK_GAP_MS) {
    clock.behind = null
    return now - newest
  }
  if (newest >= floor || now - newest <= MIN_CLOCK_GAP_MS) {
    clock.behind = null
    return 0
  }
  // Older than what the patrol already has. One such batch is usually a cached
  // position the OS hands out first, from before the walk. If the next one is
  // newer yet still too old, fixes are live and the phone's clock is ahead.
  const live = clock.behind !== null && newest > clock.behind
  clock.behind = newest
  return live ? now - newest : null
}
