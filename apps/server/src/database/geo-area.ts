import { sql, SQL } from 'drizzle-orm';
import { PgColumn } from 'drizzle-orm/pg-core';

/**
 * Area of a stored geometry in square metres, measured on the spheroid, that
 * does not throw on an invalid shape.
 *
 * Plain `ST_Area(geom::geography)` raises "lwgeom_area_spher returned area <
 * 0.0" when an invalid polygon's holes outweigh its shell: a hole drawn
 * outside the outline, or two separate shapes saved as one polygon. One such
 * row fails the whole query, so a single bad site turned a workspace's entire
 * project list into a 500. Invalid shapes are repaired with ST_MakeValid
 * first, and ST_CollectionExtract(..., 3) keeps only the polygon parts, since
 * ST_MakeValid can also hand back lines and points. Valid shapes take the
 * same path as before, so their areas do not change.
 *
 * Pass a column, or `sql.raw('s.location')` inside a raw query with aliases.
 */
export function safeAreaSqm(geom: PgColumn | SQL): SQL {
  return sql`ST_Area((CASE WHEN ST_IsValid(${geom}) THEN ${geom} ELSE ST_CollectionExtract(ST_MakeValid(${geom}), 3) END)::geography)`;
}
