/**
 * The extra rights a member can really use. Observers only look, so rights left
 * over from an earlier role (or set through the API) do not count for them.
 */
export function effectiveExtraPermissions(
  role: string,
  extraPermissions: string[] | null | undefined,
): string[] {
  return role === 'observer' ? [] : (extraPermissions ?? []);
}
