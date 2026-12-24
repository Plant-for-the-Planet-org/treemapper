import { NextResponse } from 'next/server';
import type { GithubActivity } from '@/component/product/useGithubActivity';

const REPO = 'Plant-for-the-Planet-org/treemapper';
const HOUR = 60 * 60;
const DAY_MS = 24 * HOUR * 1000;

async function count(query: string): Promise<number> {
  const params = new URLSearchParams({ q: `repo:${REPO} ${query}`, per_page: '1' });
  const response = await fetch(`https://api.github.com/search/issues?${params}`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'treemapper-web' },
    next: { revalidate: HOUR },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  const { total_count: total } = await response.json();
  if (typeof total !== 'number') throw new Error('GitHub sent no count');
  return total;
}

/**
 * Counts for the open source banner on the product page. Read here and not in
 * the browser, because GitHub allows only a few searches per minute without a
 * token, and so that visitors' browsers never talk to GitHub.
 */
export async function GET() {
  // Whole days, so the search stays the same (and cached) for the day.
  const since = new Date(Date.now() - 30 * DAY_MS).toISOString().slice(0, 10);

  try {
    const [openIssues, openPullRequests, mergedLastMonth] = await Promise.all([
      count('is:issue is:open'),
      count('is:pr is:open'),
      count(`is:pr is:merged merged:>=${since}`),
    ]);
    const activity: GithubActivity = { openIssues, openPullRequests, mergedLastMonth };
    return NextResponse.json(activity, {
      headers: { 'Cache-Control': `public, max-age=300, s-maxage=${HOUR}` },
    });
  } catch {
    // The banner leaves the numbers out.
    return NextResponse.json({ error: 'unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
