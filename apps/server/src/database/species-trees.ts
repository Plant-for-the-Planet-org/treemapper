import { and, inArray, sql, SQL } from 'drizzle-orm';
import { tree } from './schema';

/**
 * The trees of these species rows, in the records the rows belong to.
 *
 * Older imports linked some trees to the species row of another record, often in
 * another project. Whoever edits a record may not change those, so every species
 * edit finds its trees through this and never by `intervention_species_id` alone.
 */
export const ownTreesOf = (speciesRowIds: number[]): SQL =>
  and(
    inArray(tree.interventionSpeciesId, speciesRowIds),
    sql`${tree.interventionId} = (SELECT own.intervention_id FROM intervention_species own WHERE own.id = ${tree.interventionSpeciesId})`,
  )!;
