// Limits every GPS screen shares, so the tile colour, the poor-accuracy
// warning and the filters can never disagree about what "poor" means.
//
// Accuracy is the phone's own estimate: a radius in metres that the true
// position falls inside about two times in three (one standard deviation on
// both iOS and Android). It is a model, not a measurement, which is why the
// limits are generous and every warning can be overridden.

// Under this the tile is green.
export const GOOD_ACCURACY_M = 10

// At or over this the tile is red, the poor-accuracy warning shows, walked
// boundaries skip the reading and averaging leaves it out.
export const POOR_ACCURACY_M = 30

// Past this age a stored reading no longer describes where the user stands,
// and nothing may be saved against it as though it did.
export const FIX_MAX_AGE_MS = 60_000

// The shared watch asks for a reading every second. When none has arrived for
// this long the tile says it is searching instead of showing the last number
// as if it were live.
export const LIVE_FIX_TIMEOUT_MS = 10_000
