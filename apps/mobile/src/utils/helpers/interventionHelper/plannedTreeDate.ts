import { InterventionData, SampleTree } from 'src/types/interface/slice.interface'

/**
 * The planting date of a tree that was planned on the web.
 *
 * A plan arrives with the day it was made as its date, on the record and on the
 * tree. That is not the day the tree was planted, so it must never be shown or
 * uploaded as one:
 * - not recorded yet: today, which the worker can change on the plan screen
 * - recorded with a date of its own: that date
 * - recorded by an app version that kept the day of the plan: the day the
 *   record was last saved, the closest this phone knows
 */
export const plannedTreePlantingDate = (
    intervention: Pick<InterventionData, 'status' | 'intervention_date' | 'last_updated_at'> | null | undefined,
    tree: Pick<SampleTree, 'plantation_date'> | null | undefined,
    now = Date.now(),
): number => {
    if (!intervention || !tree || intervention.status === 'SYNCED') return now
    if (tree.plantation_date && tree.plantation_date !== intervention.intervention_date) {
        return tree.plantation_date
    }
    return intervention.last_updated_at || now
}
