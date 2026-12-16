#!/usr/bin/env node
/**
 * Bakes the product page's headline numbers into the build.
 *
 * Runs in the Dockerfile right before `next build`, so every deploy picks up
 * fresh counts and the page itself never calls an API. It reads the live
 * production server, because the server being deployed is not running yet and
 * the build has no database.
 *
 * Each count is rounded down to a clean figure, so the claim on the page
 * always holds. If the fetch fails for any reason, the numbers already in
 * platform-stats.json stay as they are and the build carries on.
 *
 * Usage: node apps/web/scripts/fetch-platform-stats.mjs
 * Override the source with PLATFORM_STATS_URL.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_URL = 'https://dash.treemapper.app/api/server/platform-stats';
const TIMEOUT_MS = 10_000;

const here = dirname(fileURLToPath(import.meta.url));
const OUT_FILE = join(here, '../src/component/product/platform-stats.json');

/** 2728 -> 2700, 1854 -> 1800, 137 -> 130, 42 -> 42. Never rounds up. */
function roundDown(n) {
  const step = n >= 1000 ? 100 : n >= 100 ? 10 : 1;
  return Math.floor(n / step) * step;
}

function isCount(v) {
  return Number.isInteger(v) && v > 0;
}

async function main() {
  const url = process.env.PLATFORM_STATS_URL || DEFAULT_URL;
  const current = await readFile(OUT_FILE, 'utf8');

  let data;
  try {
    const res = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = (await res.json())?.data;
  } catch (err) {
    console.warn(`[platform-stats] Could not fetch ${url} (${err.message}). Keeping the numbers in the repo.`);
    return;
  }

  if (!data || !isCount(data.users) || !isCount(data.projects) || !isCount(data.countries)) {
    console.warn('[platform-stats] Response had no usable counts. Keeping the numbers in the repo.');
    return;
  }

  // "+" only when rounding dropped something: 130 countries reads as 130, not 130+.
  const stat = n => ({ value: roundDown(n), plus: roundDown(n) < n });
  const next = {
    users: stat(data.users),
    projects: stat(data.projects),
    countries: stat(data.countries),
    fetchedAt: data.generatedAt ?? new Date().toISOString(),
  };

  await writeFile(OUT_FILE, `${JSON.stringify(next, null, 2)}\n`);
  console.log(
    `[platform-stats] ${data.users} users, ${data.projects} projects, ${data.countries} countries` +
      ` -> showing ${next.users.value}, ${next.projects.value}, ${next.countries.value}.` +
      ` Was ${JSON.parse(current).fetchedAt ? 'fetched ' + JSON.parse(current).fetchedAt : 'the repo default'}.`,
  );
}

main().catch(err => {
  // Never fail the deploy over a marketing number.
  console.warn(`[platform-stats] Skipped: ${err.message}`);
});
