import type Realm from 'realm'
import { RealmSchema } from 'src/types/enum/db.enum'
import { InterventionData, PlantedPlotSpecies, SampleTree } from 'src/types/interface/slice.interface'

/**
 * Which trees are due to be measured again.
 *
 * The server says when each tree is due (`GET /mobile/remeasurement/due`),
 * because only it knows the visits of other people. The phone keeps that answer
 * and compares it with today, so trees also turn due without a connection.
 *
 * The map, its filter and the pins read two stored flags, `remeasurement_requires`
 * on the tree and `remeasurement_required` on the record. `applyDueTrees` is what
 * sets them. Plots have no such flag and ask `isPlantDue`.
 */

/** Server id to the moment the tree is due. A single tree goes by its record's id. */
export interface DueTrees {
  single: Record<string, number>
  sample: Record<string, number>
  plot: Record<string, number>
}

export interface DueState {
  /** When the answer was asked for, by this phone's clock. 0 = never. */
  fetchedAt: number
  due: DueTrees
  /**
   * Trees the user chose to skip, with the date they were due then. The server
   * is not told about a skip, so the tree stays away until that date changes.
   */
  skipped: Record<string, number>
}

export const emptyDueState = (): DueState => ({
  fetchedAt: 0,
  due: { single: {}, sample: {}, plot: {} },
  skipped: {},
})

const isDue = (state: DueState, at: number | undefined, id: string, now: number): boolean =>
  at !== undefined && at <= now && state.skipped[id] !== at

/** How many trees are due by date alone. Cheap: it reads no records. */
export const countDueDates = (state: DueState, now: number): number =>
  [state.due.single, state.due.sample].reduce(
    (sum, entries) => sum + Object.keys(entries).filter(id => isDue(state, entries[id], id, now)).length, 0)

export const isPlantDue = (state: DueState, plant: PlantedPlotSpecies, now: number): boolean => {
  if (!plant.is_alive || !plant.server_tree_id) return false
  if (!isDue(state, state.due.plot[plant.server_tree_id], plant.server_tree_id, now)) return false
  return ![...plant.timeline].some(visit => visit.sync_status !== 'SYNCED' || visit.date >= state.fetchedAt)
}

/**
 * Sets the flags. Returns the due trees and the server ids of trees visited on
 * this phone. The caller takes those out of the stored answer: once such a visit
 * is uploaded nothing here tells it from an older one, and the tree would be due
 * again until the next answer.
 */
export const applyDueTrees = (
  realm: Realm,
  state: DueState,
  now: number,
): { due: SampleTree[]; visited: string[] } => {
  const visited: string[] = []
  const dueIds = new Set<string>()
  const due: SampleTree[] = []

  // A record made on this phone keeps its own ids, so it is found by the id the
  // server gave it. Built only when a plain lookup misses.
  let ownTrees: Map<string, string> | null = null
  const findSample = (id: string): SampleTree | null => {
    const direct = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, id)
    if (direct) return direct
    if (!ownTrees) {
      ownTrees = new Map()
      for (const tree of realm.objects<SampleTree>(RealmSchema.TreeDetail).filtered('sloc_id != ""')) {
        ownTrees.set(tree.sloc_id, tree.tree_id)
      }
    }
    const own = ownTrees.get(id)
    return own ? realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, own) : null
  }
  let ownRecords: Map<string, string> | null = null
  const findSingle = (id: string): SampleTree | null => {
    let record = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, id)
    if (!record) {
      if (!ownRecords) {
        ownRecords = new Map()
        for (const el of realm.objects<InterventionData>(RealmSchema.Intervention).filtered('location_id != ""')) {
          ownRecords.set(el.location_id, el.intervention_id)
        }
      }
      const own = ownRecords.get(id)
      record = own ? realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, own) : null
    }
    return record?.sample_trees[0] ?? null
  }

  // Visits the server did not count yet: not sent, or made after the answer.
  const visitedHere = new Set([...realm.objects<SampleTree>(RealmSchema.TreeDetail).filtered(
    'status == "REMEASUREMENT_DATA_UPLOAD" OR status == "REMEASUREMENT_EVENT_UPDATE" OR ANY history.eventDate >= $0',
    state.fetchedAt,
  )].map(tree => tree.tree_id))

  const check = (entries: Record<string, number>, find: (id: string) => SampleTree | null) => {
    for (const id of Object.keys(entries)) {
      if (!isDue(state, entries[id], id, now)) continue
      const tree = find(id)
      if (!tree?.is_alive) continue
      const treeId = tree.tree_id
      if (visitedHere.has(treeId)) {
        visited.push(id)
        continue
      }
      dueIds.add(treeId)
      due.push(tree)
    }
  }
  check(state.due.sample, findSample)
  check(state.due.single, findSingle)

  // Copies, because a live result loses a row the moment its flag changes.
  const settled = [...realm.objects<SampleTree>(RealmSchema.TreeDetail).filtered('remeasurement_requires == true')]
    .filter(tree => !dueIds.has(tree.tree_id))
  const raised = due.filter(tree => !tree.remeasurement_requires)
  const records = new Map<string, InterventionData>()
  const collect = (record: InterventionData) => records.set(record.intervention_id, record)
  for (const tree of [...settled, ...raised]) {
    const stored = tree as unknown as Realm.Object
    stored.linkingObjects<any>(RealmSchema.Intervention, 'sample_trees').forEach(collect)
  }
  const flagged = realm.objects<InterventionData>(RealmSchema.Intervention).filtered('remeasurement_required == true')
  Array.from(flagged).forEach(collect)

  const flips = () => [...records.values()].filter(
    record => record.remeasurement_required !== record.sample_trees.some(tree => dueIds.has(tree.tree_id)))
  if (settled.length > 0 || raised.length > 0 || flips().length > 0) {
    realm.write(() => {
      settled.forEach(tree => { tree.remeasurement_requires = false })
      raised.forEach(tree => { tree.remeasurement_requires = true })
      flips().forEach(record => { record.remeasurement_required = !record.remeasurement_required })
    })
  }
  return { due, visited }
}
