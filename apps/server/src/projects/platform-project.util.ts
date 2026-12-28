/**
 * Whether a workspace is the Plant-for-the-Planet platform workspace. The one
 * definition of the rule: clients read the `isPlatform` flag the project routes
 * send instead of repeating it.
 */
export function isPlatformWorkspace(
  workspace: { slug?: string | null; type?: string | null } | null | undefined,
): boolean {
  return workspace?.slug === 'platform-projects' || workspace?.type === 'platform';
}
