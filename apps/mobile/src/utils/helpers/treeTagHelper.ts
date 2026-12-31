import Realm from 'realm'
import { RealmSchema } from 'src/types/enum/db.enum'
import { History, InterventionData, SampleTree } from 'src/types/interface/slice.interface'

// A replaced tag is kept on the remeasurement's history entry, among its
// additionalDetails, so no Realm schema change is needed.
const TAG_CHANGE_KEY = 'tagChange'

export interface TagChange {
    from: string
    to: string
}

// The same characters the capture screen accepts, plus empty for a lost tag.
export const isValidTag = (tag: string) => /^[a-zA-Z0-9 -]*$/.test(tag)

export const tagChangeDetail = (change: TagChange) => ({
    key: TAG_CHANGE_KEY,
    value: JSON.stringify(change),
    accessType: 'app' as const,
})

export const readTagChange = (history?: Pick<History, 'additionalDetails'> | null): TagChange | null => {
    const details = Array.from(history?.additionalDetails ?? []) as { key: string; value: string }[]
    const entry = details.find(el => el.key === TAG_CHANGE_KEY)
    if (!entry) return null
    try {
        const { from, to } = JSON.parse(entry.value)
        return { from: from || '', to: to || '' }
    } catch {
        return null
    }
}

/** The first tag change on this tree that the server does not have yet. */
export const pendingTagChange = (tree: Pick<SampleTree, 'history'>): TagChange | null => {
    for (const entry of Array.from(tree.history ?? [])) {
        if (entry.dataStatus === 'SYNCED') continue
        const change = readTagChange(entry)
        if (change) return change
    }
    return null
}

/**
 * Whether another tree of the same project on this phone has the tag. Only a
 * hint: the phone may hold old data or not every tree, so the server decides.
 */
export const isTagUsedOnDevice = (realm: Realm, tag: string, treeId: string, interventionId: string): boolean => {
    if (!tag) return false
    const projectOf = (id: string) =>
        realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, id)?.project_id
    const projectId = projectOf(interventionId)
    if (!projectId) return false
    const matches = realm
        .objects<SampleTree>(RealmSchema.TreeDetail)
        .filtered('tag_id ==[c] $0 AND tree_id != $1', tag, treeId)
    return matches.some(el => projectOf(el.intervention_id) === projectId)
}
