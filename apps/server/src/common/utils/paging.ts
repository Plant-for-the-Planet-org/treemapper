/**
 * Query-string paging, parsed once.
 *
 * Query values arrive as strings unless a class DTO with `@Type(() => Number)`
 * converts them, and many routes take an interface or a bare `@Query('limit')`.
 * Mixing those strings into arithmetic is how `offset + limit` turned into
 * string concatenation. These helpers always return integers within bounds.
 */

/** Parse an integer and clamp it; anything unparseable gives the fallback. */
export function toBoundedInt(raw: unknown, fallback: number, min: number, max: number): number {
  const n = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/** A list's limit: defaults when absent, never above `max`. */
export function toLimit(raw: unknown, fallback = 20, max = 100): number {
  return toBoundedInt(raw, fallback, 1, max);
}

/** Page number (1-based) and limit, plus the matching offset. */
export function toPageParams(
  raw: { page?: unknown; limit?: unknown },
  options: { defaultLimit?: number; maxLimit?: number; maxPage?: number } = {},
): { page: number; limit: number; offset: number } {
  const limit = toLimit(raw.limit, options.defaultLimit ?? 20, options.maxLimit ?? 100);
  // A page cap keeps OFFSET from becoming a full-table scan on demand.
  const page = toBoundedInt(raw.page, 1, 1, options.maxPage ?? 10_000);
  return { page, limit, offset: (page - 1) * limit };
}
