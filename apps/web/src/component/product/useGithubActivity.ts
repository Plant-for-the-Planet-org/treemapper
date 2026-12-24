import { useEffect, useState } from 'react';

export interface GithubActivity {
  openIssues: number;
  openPullRequests: number;
  /** Pull requests merged in the last 30 days. */
  mergedLastMonth: number;
}

/** Null until the counts are there, and for good when GitHub cannot be reached. */
export function useGithubActivity() {
  const [activity, setActivity] = useState<GithubActivity | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/github-activity', { signal: controller.signal })
      .then(response => (response.ok ? response.json() : null))
      .then(setActivity)
      .catch(() => {});
    return () => controller.abort();
  }, []);

  return activity;
}
