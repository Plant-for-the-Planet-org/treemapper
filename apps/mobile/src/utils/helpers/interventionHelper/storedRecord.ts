import moment from 'moment'
import { Realm } from '@realm/react'
import { RealmSchema } from 'src/types/enum/db.enum'
import { InterventionData, PlantedSpecies, SampleTree } from 'src/types/interface/slice.interface'
import { INTERVENTION_STATUS } from 'src/types/type/app.type'

/**
 * How a record from the server meets the one this phone already has.
 *
 * A record made on this phone keeps its own ids for life. The upload only notes
 * what the server calls it: `location_id` on the record, `sloc_id` on each tree.
 * A downloaded record uses the server's ids for everything. So the server's
 * version has to be looked up both ways: looking for the server's id alone
 * misses every record made here, and the phone then stores a second copy of it.
 */

export const findOwnRecord = (
  realm: Realm,
  serverId: string,
  clientId?: string | null,
): InterventionData | null => {
  if (!serverId) return null
  const uploaded = realm
    .objects<InterventionData>(RealmSchema.Intervention)
    .filtered('location_id == $0 AND intervention_id != $0', serverId)
  if (uploaded.length > 0) return uploaded[0]
  // Sent, but the answer never arrived, so the record does not know its server
  // id yet. The server does know the phone's: it keeps it as `idempotencyKey`.
  if (!clientId || clientId === serverId) return null
  return realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, clientId)
}

/**
 * Whether the server has this record, also when only a part of it went up yet.
 * Such a record cannot be deleted on the phone: there is no route for it, so it
 * would stay on the dashboard and come back with the next refresh.
 */
export const isOnServer = (
  record: Pick<InterventionData, 'status' | 'location_id' | 'hid'>,
): boolean =>
  !!record.location_id || !!record.hid || !['INITIALIZED', 'PENDING_DATA_UPLOAD'].includes(record.status)

/** The status of a visit, and of its tree, until the server has it. */
export const UNSENT_VISIT: INTERVENTION_STATUS[] = ['REMEASUREMENT_DATA_UPLOAD', 'REMEASUREMENT_EVENT_UPDATE']

/**
 * The status the record should have, judged by its trees. The sync only looks at
 * records that are not SYNCED, so a visit on a SYNCED one would never be sent,
 * and a record that waits for a visit none of its trees has would wait for ever.
 * Both came from measuring a tree on the second copy of a record.
 */
export const statusFromTrees = (record: InterventionData): INTERVENTION_STATUS => {
  if (record.status === 'SYNCED' && record.sample_trees.some(tree => UNSENT_VISIT.includes(tree.status))) {
    return 'PENDING_REMEASUREMENT_SYNC'
  }
  if (record.status === 'PENDING_REMEASUREMENT_SYNC' && record.sample_trees.every(tree => tree.status === 'SYNCED')) {
    return 'SYNCED'
  }
  return record.status
}

/**
 * Puts visits back in the queue that no sync looks at any more. Saving a visit takes
 * two writes, the tree first and then the record, so an app that is closed in between
 * leaves it on a record that counts as sent. And app versions up to 3.0.9 could mark a
 * tree as sent while a corrected visit on it still waited. Runs at every start.
 */
export const requeueForgottenVisits = (realm: Realm): number => {
  const waiting = UNSENT_VISIT.map(status => `sample_trees.history.dataStatus == "${status}"`).join(' OR ')
  // A copy, because each record leaves the live result as soon as its status changes.
  const records = [...realm
    .objects<InterventionData>(RealmSchema.Intervention)
    .filtered(`status == "SYNCED" AND is_planned == false AND (${waiting})`)]
  if (records.length === 0) return 0
  realm.write(() => {
    records.forEach(record => {
      record.sample_trees.forEach(tree => {
        const visit = tree.history.find(el => UNSENT_VISIT.includes(el.dataStatus))
        if (visit) tree.status = visit.dataStatus
      })
      record.status = 'PENDING_REMEASUREMENT_SYNC'
    })
  })
  return records.length
}

/**
 * Frees single trees that were uploaded but never learned their server id. App versions
 * up to 3.0.9 noted the upload in two writes, and an app closed in between left the tree
 * without one. Sending the tree again is no way out, because those versions sent no id
 * of their own and the server would save it twice. But the server also finds a single
 * tree by the id of its record, and that id is here. Runs at every start.
 */
export const repairHalfUploadedTrees = (realm: Realm): number => {
  const stuck = [...realm
    .objects<InterventionData>(RealmSchema.Intervention)
    .filtered(`intervention_key == "single-tree-registration" AND is_planned == false
      AND status IN {"PENDING_TREE_IMAGE", "PENDING_REMEASUREMENT_SYNC"}
      AND hid != "" AND location_id != "" AND ANY sample_trees.sloc_id == ""`)]
  if (stuck.length === 0) return 0
  realm.write(() => {
    stuck.forEach(record => {
      const tree = record.sample_trees[0]
      tree.sloc_id = record.location_id
      tree.parent_id = record.location_id
      // Back to where the upload stopped: the photo is next. A visit noted since then
      // follows, see requeueForgottenVisits.
      tree.status = 'PENDING_TREE_IMAGE'
      record.status = 'PENDING_TREE_IMAGE'
    })
  })
  return stuck.length
}

const isSameDay = (a: number, b: number) => moment(a).isSame(b, 'day')

const UNKNOWN_SPECIES = 'unknown'

// The server has no id for the unknown species, the phone calls it 'unknown'.
const speciesKey = (guid: string) => guid || UNKNOWN_SPECIES

// Only what can change on the dashboard. The rest of the tree belongs to the
// phone and is left out on purpose, because Realm keeps what an update does not
// name: its ids, its local photo, the visits made here, and that it is dead. The
// server sends neither the visits nor the death, so copying its empty answers
// over them made dead trees alive again on every refresh.
const mergeTree = (mine: SampleTree, theirs: SampleTree, madeHere: boolean): Partial<SampleTree> => {
  const merged: Partial<SampleTree> = {
    tree_id: mine.tree_id,
    latitude: theirs.latitude,
    longitude: theirs.longitude,
    // The server writes 0 for a size it does not have.
    specie_height: theirs.specie_height || mine.specie_height,
    specie_diameter: theirs.specie_diameter || mine.specie_diameter,
    tag_id: theirs.tag_id || (madeHere ? mine.tag_id : ''),
    cdn_image_url: theirs.cdn_image_url || mine.cdn_image_url,
    is_alive: mine.is_alive && theirs.is_alive,
    remeasurement_requires: theirs.remeasurement_requires,
  }
  if (!isSameDay(mine.plantation_date, theirs.plantation_date)) {
    merged.plantation_date = theirs.plantation_date
  }
  if (speciesKey(theirs.species_guid) !== speciesKey(mine.species_guid)) {
    merged.species_guid = theirs.species_guid
    merged.specie_name = theirs.specie_name
    merged.local_name = theirs.local_name
  }
  if (theirs.history.length > 0) {
    merged.history = theirs.history
  }
  return merged
}

// The server lists the sample trees of these two types only. For any other type
// an empty list says nothing about the trees.
const TYPES_WITH_LISTED_TREES = ['multi-tree-registration', 'enrichment-planting']

// Null means: leave the trees as they are.
const mergeTrees = (
  mine: InterventionData,
  server: InterventionData,
  madeHere: boolean,
  treesOfCopy: SampleTree[],
): Partial<SampleTree>[] | null => {
  if (server.intervention_key === 'single-tree-registration') {
    // One record, one tree, so there is nothing to look up. The ids would not
    // match either: the server lists this tree under the id of the record.
    const [theirs] = server.sample_trees
    if (!theirs) return null
    if (mine.sample_trees.length === 0) return [{ ...theirs, intervention_id: mine.intervention_id }]
    return mine.sample_trees.map((tree, index) =>
      index === 0 ? mergeTree(tree, theirs, madeHere) : { tree_id: tree.tree_id })
  }
  if (!TYPES_WITH_LISTED_TREES.includes(server.intervention_key)) return null
  if (madeHere && server.sample_trees.length === 0) return null

  const matched = new Set<string>()
  const merged: Partial<SampleTree>[] = []
  mine.sample_trees.forEach(tree => {
    const theirs = server.sample_trees.find(el => el.tree_id === (tree.sloc_id || tree.tree_id))
      ?? server.sample_trees.find(el => !!el.hid && el.hid === tree.hid)
    if (theirs) {
      matched.add(theirs.tree_id)
      merged.push(mergeTree(tree, theirs, madeHere))
    } else if (!tree.sloc_id) {
      // It never got an id from the server, so this may be the only one there is.
      merged.push({ tree_id: tree.tree_id })
    }
    // Otherwise the server knew the tree and no longer lists it: it was deleted
    // on the dashboard.
  })
  server.sample_trees.forEach(tree => {
    if (matched.has(tree.tree_id)) return
    // The second copy of the record may list this tree already. It is stored
    // once, so writing it as a new one would wipe the visits noted there.
    const stored = treesOfCopy.find(el => el.tree_id === tree.tree_id)
    merged.push({
      ...(stored ? mergeTree(stored, tree, false) : tree),
      intervention_id: mine.intervention_id,
    })
  })
  return merged
}

// Null means: the list is the same. The entries have no id of their own, so
// writing an unchanged list again would only leave dead rows behind.
const mergeSpecies = (mine: PlantedSpecies[], theirs: PlantedSpecies[]): PlantedSpecies[] | null => {
  if (theirs.length === 0) return null
  const isSame = mine.length === theirs.length && mine.every((el, index) =>
    speciesKey(el.guid) === speciesKey(theirs[index].guid) && el.count === theirs[index].count)
  if (isSame) return null
  return theirs.map(el => {
    const known = mine.find(own => speciesKey(own.guid) === speciesKey(el.guid))
    return known ? { ...known, count: el.count } : el
  })
}

/**
 * What to write so that a stored record shows what the server has.
 *
 * Meant for `realm.create(..., UpdateMode.All)`, and only for a record without
 * unsent work. `mine` is a plain copy, not the live object. `treesOfCopy` are the
 * trees of the second copy that older app versions stored of a record made here.
 *
 * A downloaded record takes everything from the server except what its trees
 * collected on this phone. A record made here takes only what the dashboard can
 * edit: its ids are what the screens and the sync hold on to, and its form
 * answers and extra data exist as such only here (the upload folds them into the
 * metadata, so taking that back would list them twice).
 */
export const mergeServerRecord = (
  mine: InterventionData,
  server: InterventionData,
  treesOfCopy: SampleTree[] = [],
): Partial<InterventionData> => {
  const madeHere = mine.intervention_id !== server.intervention_id
  const trees = mergeTrees(mine, server, madeHere, treesOfCopy) as SampleTree[] | null

  if (!madeHere) return { ...server, sample_trees: trees ?? mine.sample_trees }

  const merged: Partial<InterventionData> = {
    intervention_id: mine.intervention_id,
    location_id: server.intervention_id,
    hid: server.hid || mine.hid,
    project_id: server.project_id || mine.project_id,
    site_id: server.site_id || mine.site_id,
    last_updated_at: server.last_updated_at,
  }
  if (trees) merged.sample_trees = trees
  if (merged.project_id !== mine.project_id) merged.project_name = ''
  if (merged.site_id !== mine.site_id) merged.site_name = ''

  // The server keeps the day. The phone also knows the time, so the same day
  // is no reason to write.
  if (server.intervention_date && !isSameDay(mine.intervention_date, server.intervention_date)) {
    merged.intervention_date = server.intervention_date
  }
  if (server.intervention_end_date
    && !isSameDay(mine.intervention_end_date || mine.intervention_date, server.intervention_end_date)) {
    merged.intervention_end_date = server.intervention_end_date
  }
  if (server.location.coordinates && server.location.coordinates !== mine.location?.coordinates) {
    merged.location_type = server.location_type
    merged.location = server.location
    merged.coords = server.coords
  }
  const species = mergeSpecies(mine.planted_species, server.planted_species)
  if (species) merged.planted_species = species

  if (server.fix_required === 'NO') {
    merged.fix_required = 'NO'
    merged.fix_reason = ''
  }
  return merged
}

/**
 * Before the second copy of a record goes, the record keeps what was noted on the
 * copy and what the server never sends back: the visits, and that a tree is dead.
 * Both must be live objects inside a write.
 */
export const takeOverVisits = (own: InterventionData, copy: InterventionData) => {
  const isSingle = own.intervention_key === 'single-tree-registration'
  copy.sample_trees.forEach((copied, index) => {
    const tree = isSingle
      ? own.sample_trees[index]
      : own.sample_trees.find(el => el.sloc_id === copied.tree_id)
    if (!tree || tree.tree_id === copied.tree_id) return
    copied.history.forEach(visit => {
      if (!tree.history.some(el => el.history_id === visit.history_id)) {
        tree.history.push(visit)
      }
    })
    if (!copied.is_alive) tree.is_alive = false
  })
}
