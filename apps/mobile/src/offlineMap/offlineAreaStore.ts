import { useEffect, useSyncExternalStore } from 'react'
import {
  LngLatBounds,
  OfflineManager,
  OfflinePack,
  OfflinePackStatus,
} from '@maplibre/maplibre-react-native'
import NetInfo from '@react-native-community/netinfo'
import Realm from 'realm'
import { usePostHog } from 'posthog-react-native'
import PostHog from 'posthog-react-native'
import { RealmSchema } from 'src/types/enum/db.enum'
import { AnalyticsEvents, captureAnalyticsEvent } from 'src/utils/analytics'
import { checkOfflineStyle, offlineStyleUrl, StyleCheck } from './offlineStyle'
import {
  DETAIL_MAX_ZOOM,
  DetailLevel,
  OFFLINE_MIN_ZOOM,
  areaOfBounds,
  estimateArea,
  isValidBounds,
} from './tiles'

// The offline areas on this phone, and their downloads.
//
// MapLibre's own pack database is the catalogue: each area is one pack, and
// what a person sees about it (name, date, detail) rides in the pack's
// metadata. There is no Realm row to drift out of step with the tiles
// actually stored, and nothing to migrate. The only Realm table involved is
// the old `OfflineMap`, read to clean up after the previous screen (see
// loadOfflineAreas).
//
// Progress comes two ways on purpose. Native events are quick but lossy:
// iOS throttles them with one timer shared by every pack, and Android drops a
// status that lands within 300 ms of the last one, which can be the final
// "complete". So while a screen is watching and something is downloading,
// the status is also polled.
//
// A download does not survive the app being closed. Neither platform resumes
// a pack on its own after a restart, so an unfinished area reads "stopped"
// with a Continue button, rather than restarting data use unasked.

const META_APP = 'treemapper'
const META_KIND = 'offline-area'

export interface OfflineAreaMeta {
  app: typeof META_APP
  kind: typeof META_KIND
  v: 2
  name: string
  createdAt: number
  detail: DetailLevel
  minZoom: number
  maxZoom: number
  estimatedBytes: number
  siteName?: string
  projectId?: string
}

export type AreaState = 'downloading' | 'waiting' | 'stopped' | 'complete'

export interface OfflineArea {
  id: string
  bounds: LngLatBounds
  meta: OfflineAreaMeta
  state: AreaState
  /** 0-100. Never 100 until the pack says it is complete. */
  percentage: number
  /** Bytes saved so far. Label fonts are shared by every area but counted in each. */
  bytes: number
}

/** An area the previous offline screen saved. It never held any map (see loadOfflineAreas). */
export interface LegacyArea {
  id: string
  name: string
  bounds: LngLatBounds | null
}

export interface OfflineAreasSnapshot {
  loaded: boolean
  areas: OfflineArea[]
  legacy: LegacyArea[]
}

interface Live {
  startedAt: number
  lastProgressAt: number
  lastErrorAt: number
}

const metas = new Map<string, { meta: OfflineAreaMeta; bounds: LngLatBounds }>()
const statuses = new Map<string, OfflinePackStatus>()
const live = new Map<string, Live>()
let legacy: LegacyArea[] = []
let loaded = false
let snapshot: OfflineAreasSnapshot = { loaded: false, areas: [], legacy: [] }
const listeners = new Set<() => void>()
let posthog: PostHog | undefined

// A pack set going moments ago can still read "inactive" while native wires
// up its observer.
const STARTING_GRACE_MS = 4000
const POLL_MS = 2000

const isOurs = (metadata: Record<string, unknown> | undefined): metadata is Record<string, unknown> & OfflineAreaMeta =>
  !!metadata && metadata.app === META_APP && metadata.kind === META_KIND

const deriveState = (id: string): AreaState => {
  const status = statuses.get(id)
  const l = live.get(id)
  if (status?.state === 'complete') return 'complete'
  const starting = !!l && Date.now() - l.startedAt < STARTING_GRACE_MS
  if (status?.state === 'active' || starting) {
    // An error after the last bit of progress is almost always the network:
    // MapLibre keeps retrying and carries on when the signal comes back.
    if (l && l.lastErrorAt > l.lastProgressAt) return 'waiting'
    return 'downloading'
  }
  return 'stopped'
}

const rebuild = () => {
  const areas: OfflineArea[] = []
  for (const [id, { meta, bounds }] of metas) {
    const status = statuses.get(id)
    const state = deriveState(id)
    const raw = status?.percentage ?? 0
    areas.push({
      id,
      bounds,
      meta,
      state,
      percentage: state === 'complete' ? 100 : Math.max(0, Math.min(99, Math.floor(raw))),
      bytes: status?.completedResourceSize ?? 0,
    })
  }
  areas.sort((a, b) => b.meta.createdAt - a.meta.createdAt)
  snapshot = { loaded, areas, legacy }
  listeners.forEach((l) => l())
  schedulePoll()
}

const applyStatus = (id: string, status: OfflinePackStatus) => {
  const prev = statuses.get(id)
  const l = live.get(id)
  if (l && (!prev || status.completedResourceCount > prev.completedResourceCount)) {
    l.lastProgressAt = Date.now()
  }
  statuses.set(id, status)
  // Only downloads started or continued in this session have a `live`
  // entry, so a pack that was already complete on disk never counts here,
  // while one that finishes on its very first status (everything already
  // stored) still does.
  if (l && prev?.state !== 'complete' && status.state === 'complete') {
    const entry = metas.get(id)
    if (entry) {
      captureAnalyticsEvent(posthog, AnalyticsEvents.OFFLINE_MAP_DOWNLOADED, {
        detail: entry.meta.detail,
        area_km2: Math.round(areaOfBounds(entry.bounds) * 100) / 100,
        size_mb: Math.round(status.completedResourceSize / (1024 * 1024)),
      })
    }
    live.delete(id)
  }
}

const onProgress = (pack: OfflinePack, status: OfflinePackStatus) => {
  if (!metas.has(pack.id)) return
  applyStatus(pack.id, status)
  rebuild()
}

const onError = (pack: OfflinePack) => {
  const l = live.get(pack.id)
  if (!l) return
  l.lastErrorAt = Date.now()
  rebuild()
}

// --- polling -----------------------------------------------------------------

let pollTimer: ReturnType<typeof setTimeout> | null = null
let polling = false

const needsPoll = () =>
  listeners.size > 0 && snapshot.areas.some((a) => a.state === 'downloading' || a.state === 'waiting')

function schedulePoll() {
  if (pollTimer || polling || !needsPoll()) return
  pollTimer = setTimeout(poll, POLL_MS)
}

async function poll() {
  pollTimer = null
  polling = true
  try {
    for (const area of snapshot.areas) {
      if (area.state !== 'downloading' && area.state !== 'waiting') continue
      try {
        const pack = await OfflineManager.getPack(area.id)
        const status = await pack.status()
        if (status) applyStatus(area.id, status)
      } catch {
        // The pack went away (deleted meanwhile). The next load drops it.
      }
    }
  } finally {
    polling = false
    rebuild()
  }
}

// --- loading -----------------------------------------------------------------

let loading: Promise<void> | null = null

/**
 * Reads every pack on the phone. Safe to call on each visit; concurrent calls
 * share one pass.
 *
 * It also tidies up after the previous offline screen, which passed MapLibre a
 * satellite *tile* URL where a style URL belongs. The "style" that came back
 * was a JPEG, so every area it saved finished instantly with no map in it.
 * Those areas still have a Realm row; they are listed as legacy so the person
 * can save them again. Its delete button only re-validated the pack, so packs
 * from areas the person deleted are still on the phone with no row; those go
 * now, without asking, since they hold nothing.
 */
export const loadOfflineAreas = (realm: Realm): Promise<void> => {
  if (loading) return loading
  loading = (async () => {
    try {
      const rows = realm
        .objects<{ name: string; areaName: string }>(RealmSchema.OfflineMap)
        .map((r) => ({ id: r.name, name: r.areaName }))
      const legacyIds = new Set(rows.map((r) => r.id))
      const legacyBounds = new Map<string, LngLatBounds>()

      const packs = await OfflineManager.getPacks()
      const seen = new Set<string>()
      for (const pack of packs) {
        const metadata = pack.metadata as Record<string, unknown> | undefined
        if (isOurs(metadata)) {
          seen.add(pack.id)
          if (!isValidBounds(pack.bounds)) continue
          metas.set(pack.id, { meta: metadata, bounds: pack.bounds })
          try {
            const status = await pack.status()
            if (status) statuses.set(pack.id, status)
          } catch {
            // Listed as stopped; Continue or Delete still work.
          }
        } else if (legacyIds.has(pack.id)) {
          if (isValidBounds(pack.bounds)) legacyBounds.set(pack.id, pack.bounds)
        } else if (typeof metadata?.waterCheckFor === 'string' && legacyIds.has(metadata.waterCheckFor)) {
          // Removed together with its legacy area.
        } else {
          OfflineManager.deletePack(pack.id).catch(() => {})
        }
      }
      for (const id of [...metas.keys()]) {
        if (!seen.has(id)) {
          metas.delete(id)
          statuses.delete(id)
          live.delete(id)
        }
      }
      legacy = rows.map((r) => ({ ...r, bounds: legacyBounds.get(r.id) ?? null }))
    } catch (err) {
      if (__DEV__) console.warn('[offlineAreas] load failed', err)
    } finally {
      loaded = true
      loading = null
      rebuild()
    }
  })()
  return loading
}

// --- actions -----------------------------------------------------------------

export type CreateResult =
  | { ok: true; id: string }
  | { ok: false; reason: Exclude<StyleCheck, 'ok'> | 'failed' }

export const createOfflineArea = async (input: {
  name: string
  bounds: LngLatBounds
  detail: DetailLevel
  siteName?: string
  projectId?: string
}): Promise<CreateResult> => {
  const url = offlineStyleUrl()
  const check = await checkOfflineStyle(url)
  if (check !== 'ok') return { ok: false, reason: check }

  const meta: OfflineAreaMeta = {
    app: META_APP,
    kind: META_KIND,
    v: 2,
    name: input.name,
    createdAt: Date.now(),
    detail: input.detail,
    minZoom: OFFLINE_MIN_ZOOM,
    maxZoom: DETAIL_MAX_ZOOM[input.detail],
    estimatedBytes: estimateArea(input.bounds, input.detail).bytes,
    ...(input.siteName ? { siteName: input.siteName } : {}),
    ...(input.projectId ? { projectId: input.projectId } : {}),
  }
  try {
    const pack = await OfflineManager.createPack(
      {
        mapStyle: url,
        bounds: input.bounds,
        minZoom: meta.minZoom,
        maxZoom: meta.maxZoom,
        metadata: meta as unknown as Record<string, unknown>,
      },
      onProgress,
      onError,
    )
    const now = Date.now()
    live.set(pack.id, { startedAt: now, lastProgressAt: now, lastErrorAt: 0 })
    metas.set(pack.id, { meta, bounds: input.bounds })
    rebuild()
    return { ok: true, id: pack.id }
  } catch (err) {
    if (__DEV__) console.warn('[offlineAreas] createPack failed', err)
    return { ok: false, reason: 'failed' }
  }
}

/** Picks an unfinished download back up. */
export const continueOfflineArea = async (id: string): Promise<'ok' | 'offline' | 'failed'> => {
  const net = await NetInfo.fetch()
  if (net.isConnected === false) return 'offline'
  try {
    const now = Date.now()
    live.set(id, { startedAt: now, lastProgressAt: now, lastErrorAt: 0 })
    rebuild()
    // On Android subscribing is what sets the pack going again; iOS ignores
    // the subscription and needs resume(). Calling both covers both.
    await OfflineManager.addListener(id, onProgress, onError)
    const pack = await OfflineManager.getPack(id)
    await pack.resume()
    return 'ok'
  } catch (err) {
    if (__DEV__) console.warn('[offlineAreas] resume failed', err)
    live.delete(id)
    rebuild()
    return 'failed'
  }
}

/** Stops any download and frees the space. */
export const deleteOfflineArea = async (id: string): Promise<boolean> => {
  const entry = metas.get(id)
  try {
    const pack = await OfflineManager.getPack(id)
    await pack.pause().catch(() => {})
  } catch {
    // Not loaded; deletePack below says so too.
  }
  OfflineManager.removeListener(id)
  let ok = true
  try {
    await OfflineManager.deletePack(id)
  } catch (err) {
    if (__DEV__) console.warn('[offlineAreas] delete failed', err)
    ok = false
  }
  if (ok) {
    metas.delete(id)
    statuses.delete(id)
    live.delete(id)
    if (entry) {
      captureAnalyticsEvent(posthog, AnalyticsEvents.OFFLINE_MAP_DELETED, { detail: entry.meta.detail })
    }
    rebuild()
  }
  return ok
}

/** Removes an area the previous screen saved, with whatever packs it left. */
export const removeLegacyArea = async (realm: Realm, id: string): Promise<void> => {
  try {
    const packs = await OfflineManager.getPacks()
    for (const pack of packs) {
      if (pack.id === id || pack.metadata?.waterCheckFor === id) {
        await OfflineManager.deletePack(pack.id).catch(() => {})
      }
    }
  } catch {
    // The row still goes; a leftover pack is cleaned on the next load.
  }
  try {
    realm.write(() => {
      const row = realm.objectForPrimaryKey(RealmSchema.OfflineMap, id)
      if (row) realm.delete(row)
    })
  } catch (err) {
    if (__DEV__) console.warn('[offlineAreas] legacy row delete failed', err)
  }
  legacy = legacy.filter((l) => l.id !== id)
  rebuild()
}

// --- React -------------------------------------------------------------------

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  schedulePoll()
  return () => {
    listeners.delete(listener)
  }
}

const getSnapshot = () => snapshot

export const useOfflineAreas = (): OfflineAreasSnapshot => {
  const ph = usePostHog()
  useEffect(() => {
    posthog = ph
  }, [ph])
  return useSyncExternalStore(subscribe, getSnapshot)
}

export const getOfflineArea = (id: string): OfflineArea | undefined =>
  snapshot.areas.find((a) => a.id === id)
