import { useSyncExternalStore } from 'react'
import { File, Paths } from 'expo-file-system'
import Bugsnag from '@bugsnag/expo'
import { appRealm } from 'src/db/RealmProvider'
import { getDueTrees } from 'src/api/api.fetch'
import { DueState, applyDueTrees, countDueDates, emptyDueState } from './dueTrees'

// The server's answer, kept in a file: a big project has thousands of trees,
// too much for AsyncStorage on Android, and none of it belongs in the field data.
const file = () => new File(Paths.document, 'remeasurement-due.json')

/** An answer this fresh is not asked for again when the app is opened. */
const FRESH_MS = 30 * 60 * 1000

let state: DueState = emptyDueState()
let loaded: Promise<void> | null = null
let request: Promise<boolean> | null = null
// Rises on logout, so an answer still on its way is not kept for the next user.
let session = 0
let lastApplied = ''
const listeners = new Set<() => void>()

const load = (): Promise<void> => {
  loaded ??= (async () => {
    try {
      const stored = file()
      if (stored.exists) state = { ...emptyDueState(), ...JSON.parse(await stored.text()) }
    } catch (error) {
      // A broken file is only a missing answer: the next fetch writes a new one.
      Bugsnag.notify(error as Error)
    }
  })()
  return loaded
}

const save = (next: DueState) => {
  state = next
  listeners.forEach(listener => listener())
  try {
    file().write(JSON.stringify(next))
  } catch (error) {
    Bugsnag.notify(error as Error)
  }
}

const without = (entries: Record<string, number>, ids: Set<string>) =>
  Object.fromEntries(Object.entries(entries).filter(([id]) => !ids.has(id)))

/** Brings the flags on the stored trees up to date. Works offline. */
export const applyDue = async (force = true): Promise<void> => {
  await load()
  // Never got an answer (no connection yet, or an older server): leave all as is.
  if (state.fetchedAt === 0) return
  const now = Date.now()
  const signature = `${state.fetchedAt}:${countDueDates(state, now)}`
  if (!force && signature === lastApplied) return
  const { visited } = applyDueTrees(appRealm, state, now)
  if (visited.length > 0) {
    const ids = new Set(visited)
    save({ ...state, due: { ...state.due, single: without(state.due.single, ids), sample: without(state.due.sample, ids) } })
  }
  lastApplied = `${state.fetchedAt}:${countDueDates(state, now)}`
}

/** Asks the server what is due. False when there was no usable answer. */
export const refreshDue = (force = true): Promise<boolean> => {
  // An answer on its way was asked for too early to know what just changed.
  if (request && force) return request.then(() => refreshDue())
  request ??= (async () => {
    try {
      await load()
      const age = Date.now() - state.fetchedAt
      if (!force && age >= 0 && age < FRESH_MS) {
        await applyDue(false)
        return true
      }
      const asked = Date.now()
      const startedIn = session
      const { response, success } = await getDueTrees()
      const due = response?.data
      if (session !== startedIn) return false
      if (!success || !due?.single || !due?.sample || !due?.plot) {
        await applyDue(false)
        return false
      }
      const at = (id: string) => due.single[id] ?? due.sample[id]
      // A skip counts for one due date only.
      const skipped = Object.fromEntries(Object.entries(state.skipped).filter(([id, date]) => at(id) === date))
      save({ fetchedAt: asked, due: { single: due.single, sample: due.sample, plot: due.plot }, skipped })
      await applyDue()
      return true
    } catch (error) {
      Bugsnag.notify(error as Error)
      return false
    } finally {
      request = null
    }
  })()
  return request
}

/** The user skipped a tree. `serverId` is the tree's, or the record's for a single tree. */
export const skipDueTree = async (serverId: string): Promise<void> => {
  await load()
  const at = state.due.single[serverId] ?? state.due.sample[serverId]
  if (at !== undefined) save({ ...state, skipped: { ...state.skipped, [serverId]: at } })
  await applyDue()
}

/** On logout. The next person gets their own answer. */
export const clearDue = async (): Promise<void> => {
  session += 1
  await load()
  state = emptyDueState()
  lastApplied = ''
  listeners.forEach(listener => listener())
  try {
    const stored = file()
    if (stored.exists) stored.delete()
  } catch (error) {
    Bugsnag.notify(error as Error)
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  void load().then(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** For screens that ask `isPlantDue`. */
export const useDueState = (): DueState => useSyncExternalStore(subscribe, () => state)
