import { Injectable } from '@nestjs/common';

/**
 * Which TTC contribution ids this server has shown to each project.
 *
 * TTC's allocation PUT and ignore PATCH carry no project id and TTC does not
 * check one, so a contribution id from the request body is only a claim. The
 * one cheap proof that an id belongs to a project is that TTC listed it for
 * that project, and every id the web can send came from such a list: the
 * contributions proxy. So the proxy records what it served, and the write
 * routes refuse anything else.
 *
 * Verifying against TTC directly is not an option: the list is the only read,
 * TTC serves it at ~0.7s per page, and one project has 172k contributions.
 *
 * In memory on purpose, like the rest of the cache: one dyno runs the server.
 * A restart forgets everything, and the user reloads the list once. Auto-match
 * does not go through this: its plan was read from TTC by the server itself,
 * so apply passes `contributionsVerified`.
 */
@Injectable()
export class ServedContributionsRegistry {
  // Long enough for a working session with the page open.
  private static readonly TTL_MS = 12 * 60 * 60 * 1000;
  // Bounds memory per project. Oldest entries go first.
  private static readonly MAX_PER_PROJECT = 50_000;

  // projectId -> (contributionId -> expiresAt), in insertion order.
  private readonly byProject = new Map<number, Map<number, number>>();

  remember(projectId: number, contributionIds: number[]): void {
    if (!contributionIds.length) return;
    let served = this.byProject.get(projectId);
    if (!served) {
      served = new Map();
      this.byProject.set(projectId, served);
    }
    const expiresAt = Date.now() + ServedContributionsRegistry.TTL_MS;
    for (const id of contributionIds) {
      if (!Number.isInteger(id)) continue;
      // Delete first so a refreshed id moves to the newest end.
      served.delete(id);
      served.set(id, expiresAt);
    }
    while (served.size > ServedContributionsRegistry.MAX_PER_PROJECT) {
      const oldest = served.keys().next().value as number;
      served.delete(oldest);
    }
  }

  /** The ids this project was never shown (or saw too long ago). */
  unknownIds(projectId: number, contributionIds: number[]): number[] {
    const served = this.byProject.get(projectId);
    const now = Date.now();
    return contributionIds.filter((id) => {
      const expiresAt = served?.get(id);
      if (expiresAt === undefined) return true;
      if (expiresAt <= now) {
        served!.delete(id);
        return true;
      }
      return false;
    });
  }
}
