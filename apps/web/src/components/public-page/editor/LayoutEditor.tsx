'use client'

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import Link from 'next/link'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type {
  CollisionDetection,
  DragEndEvent,
  DragMoveEvent,
  DragStartEvent,
} from '@dnd-kit/core'
import {
  GripVertical,
  Layers,
  Loader2,
  Lock,
  Plus,
  Redo2,
  RotateCcw,
  Undo2,
} from 'lucide-react'
import { updatePublicPageSettings } from '@shared-core/fetchApi/api.fetch'
import { getValidStoredToken } from '@/lib/utils/auth'
import {
  BLOCK_CATALOGUE,
  ROOT_CONTAINER,
  addBlock,
  columnContainerId,
  defaultInsertPoint,
  defaultLayout,
  duplicateBlock,
  findBlock,
  flattenBlocks,
  getContainer,
  locateBlock,
  matchesDefault,
  moveBlock,
  moveBlockTo,
  removeBlock,
  resolveLayout,
  toStoredLayout,
  updateBlock,
} from '../layout'
import { PublicProjectPageView } from '../PublicProjectPageView'
import { revalidatePublicPage } from '../revalidate'
import { isHexColor } from '../style'
import { THEMES } from '../themes'
import type { BlockId, BlockSpec, ThemeConfig } from '../themes'
import { photoPickKey } from '../types'
import type { PublicPagePhoto, PublicProjectPage } from '../types'
import { AddBlockPanel } from './AddBlockPanel'
import { ColumnZone, EditableBlock } from './EditableBlock'
import type { DropPosition } from './EditableBlock'
import { Inspector } from './Inspector'

/**
 * The public page preview, and the editor that arranges it.
 *
 * One component for both modes on purpose. The thing being edited is the page
 * itself, so there is no second rendering of it to keep in step: edit mode is
 * the same `PublicProjectPageView` with a wrapper around each block and each
 * column.
 *
 * What is saved is an **override**, not a copy. A project that has never
 * arranged anything stores nothing and keeps following its theme, and saving
 * an arrangement that happens to match the theme clears the override rather
 * than pinning today's version of it.
 *
 * Access is the server's call, not this screen's: the preview payload only
 * loads for an owner or admin, and the save goes through the same guard.
 */

const SETTINGS_WIDTH = 380
const HISTORY_LIMIT = 100

interface HistoryState {
  blocks: BlockSpec[]
  past: BlockSpec[][]
  future: BlockSpec[][]
  /** A run of changes with the same key is one undo step (typing in one field). */
  coalesce: string | null
}

type HistoryAction =
  | { type: 'set'; blocks: BlockSpec[]; coalesce?: string }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; blocks: BlockSpec[] }

function historyReducer(state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case 'set':
      if (action.coalesce && action.coalesce === state.coalesce) {
        return { ...state, blocks: action.blocks, future: [] }
      }
      return {
        blocks: action.blocks,
        past: [...state.past, state.blocks].slice(-HISTORY_LIMIT),
        future: [],
        coalesce: action.coalesce ?? null,
      }
    case 'undo': {
      const previous = state.past[state.past.length - 1]
      if (!previous) return state
      return {
        blocks: previous,
        past: state.past.slice(0, -1),
        future: [state.blocks, ...state.future],
        coalesce: null,
      }
    }
    case 'redo': {
      const [next, ...rest] = state.future
      if (!next) return state
      return { blocks: next, past: [...state.past, state.blocks], future: rest, coalesce: null }
    }
    case 'reset':
      return { blocks: action.blocks, past: [], future: [], coalesce: null }
  }
}

/** Says what a save changed for visitors. Every theme has its own layout, and only one is live. */
function whereItShows(data: PublicProjectPage, theme: ThemeConfig): string {
  if (!data.preview?.enabled) return 'Visitors see it once the page is published.'
  if (data.preview.savedTheme === theme.id) return 'Your live page now shows it.'
  return `Your live page uses the ${THEMES[data.preview.savedTheme].label} theme, so visitors do not see this one.`
}

type DropState =
  | { kind: 'block'; key: string; position: DropPosition }
  | { kind: 'zone'; container: string }
  | null

interface AddTarget {
  target: { container: string; index: number } | null
  where: string
}

export function LayoutEditor({
  data,
  theme,
  projectUid,
  accessToken,
  fontClassName,
}: {
  data: PublicProjectPage
  theme: ThemeConfig
  projectUid: string
  accessToken: string
  fontClassName: string
}) {
  const initial = useMemo(() => resolveLayout(theme, data.layout), [theme, data.layout])

  const [history, dispatch] = useReducer(historyReducer, {
    blocks: initial,
    past: [],
    future: [],
    coalesce: null,
  })
  const blocks = history.blocks
  const blocksRef = useRef(blocks)
  blocksRef.current = blocks

  const [savedJson, setSavedJson] = useState(() => JSON.stringify(toStoredLayout(initial)))
  // The layout the server holds right now. Starts as the page-load layout and
  // moves forward on every save, so Discard returns to the last save rather
  // than to what the page loaded with (which would undo a save on the next one).
  const savedBlocksRef = useRef<BlockSpec[]>(initial)
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState<AddTarget | null>(null)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [drop, setDrop] = useState<DropState>(null)
  const dropRef = useRef<DropState>(null)
  const [flashKey, setFlashKey] = useState<string | null>(null)

  // The settings panel sits under the sticky bar, whose height changes with
  // the add panel and the warnings, so it is measured rather than guessed.
  const barRef = useRef<HTMLDivElement>(null)
  const [barHeight, setBarHeight] = useState(56)
  useEffect(() => {
    const bar = barRef.current
    if (!bar) return
    const observer = new ResizeObserver(() => setBarHeight(bar.getBoundingClientRect().height))
    observer.observe(bar)
    return () => observer.disconnect()
  }, [])

  // Photos chosen in this session. The page payload only resolves choices
  // that were already saved, so without this a newly chosen photo would not
  // appear in the preview until after a save and a reload. Display only: a
  // save still sends just the choices, and the server checks them again.
  const [knownPhotos, setKnownPhotos] = useState<Record<string, PublicPagePhoto>>({})
  const rememberPhotos = useCallback((photos: PublicPagePhoto[]) => {
    setKnownPhotos((current) => {
      const next = { ...current }
      for (const photo of photos) next[photoPickKey(photo)] = photo
      return next
    })
  }, [])
  const previewData = useMemo(
    () => ({ ...data, photoPicks: { ...data.photoPicks, ...knownPhotos } }),
    [data, knownPhotos],
  )

  const brandColors = useMemo(
    () =>
      [data.organization.primaryColor, data.organization.secondaryColor].filter(
        (color): color is string => isHexColor(color),
      ),
    [data.organization],
  )

  // A new block can land many screens away from the add panel. Without this
  // scroll the click looks like it did nothing at all.
  useEffect(() => {
    if (!flashKey) return
    document
      .querySelector(`[data-pp-key="${flashKey}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const timer = window.setTimeout(() => setFlashKey(null), 2200)
    return () => window.clearTimeout(timer)
  }, [flashKey])

  const storedJson = useMemo(() => JSON.stringify(toStoredLayout(blocks)), [blocks])
  const dirty = storedJson !== savedJson
  const totalBlocks = useMemo(() => flattenBlocks(blocks).length, [blocks])

  // A layout only exists in this tab until it is saved. Closing the window
  // with changes pending would lose them silently.
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const mutate = useCallback((next: BlockSpec[], coalesce?: string) => {
    dispatch({ type: 'set', blocks: next, coalesce })
    setStatus(null)
  }, [])

  // Undo and redo from the keyboard. Inside a text field the browser's own
  // undo is the right one, so those keys are left alone there.
  useEffect(() => {
    if (!editing) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable
      if (event.key === 'Escape' && !typing) {
        setSelectedKey(null)
        setAdding(null)
        return
      }
      if (typing || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return
      event.preventDefault()
      dispatch({ type: event.shiftKey ? 'redo' : 'undo' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing])

  // A selection that no longer exists (after undo, or a remove) is dropped.
  useEffect(() => {
    if (selectedKey && !findBlock(blocks, selectedKey)) setSelectedKey(null)
  }, [blocks, selectedKey])

  const handleSave = useCallback(async () => {
    setSaving(true)
    setStatus(null)
    try {
      // Matching the theme means there is nothing worth storing. Sending null
      // clears the override instead of freezing a copy of today's theme.
      const payload = matchesDefault(theme, blocks) ? null : toStoredLayout(blocks)
      // Another tab may have signed in again since this one was opened.
      const result = await updatePublicPageSettings(getValidStoredToken() ?? accessToken, projectUid, {
        layouts: { [theme.id]: payload },
      })
      if (result?.statusCode === 401) {
        setStatus({
          kind: 'error',
          text: 'Your sign-in has ended. Sign in again in a new tab, then save here. Keep this tab open.',
        })
        return
      }
      if (result?.statusCode !== 200) throw new Error(result?.message || 'Request failed')
      void revalidatePublicPage(projectUid, data.project.slug)

      savedBlocksRef.current = blocks
      setSavedJson(JSON.stringify(toStoredLayout(blocks)))
      setStatus({
        kind: 'ok',
        text: `${payload ? 'Layout saved.' : 'Back to the theme default.'} ${whereItShows(data, theme)}`,
      })
    } catch {
      setStatus({ kind: 'error', text: 'Could not save. Nothing was changed.' })
    } finally {
      setSaving(false)
    }
  }, [accessToken, blocks, data, projectUid, theme])

  const discard = useCallback(() => {
    const saved = savedBlocksRef.current
    dispatch({ type: 'reset', blocks: saved })
    setSavedJson(JSON.stringify(toStoredLayout(saved)))
    setConfirmDiscard(false)
    setSelectedKey(null)
    setAdding(null)
    setStatus(null)
    setEditing(false)
  }, [])

  const leaveEditing = useCallback(() => {
    if (dirty) {
      setConfirmDiscard(true)
      return
    }
    setEditing(false)
    setSelectedKey(null)
    setAdding(null)
  }, [dirty])

  const addBlockOfType = (id: BlockId) => {
    const target = adding?.target ?? defaultInsertPoint(blocks, id, selectedKey)
    const result = addBlock(blocks, id, theme, target)
    if (result.blocks === blocks) return
    mutate(result.blocks)
    setAdding(null)
    setFlashKey(result.key)
    // The new block is selected so its settings are open straight away: a
    // block with words or images is useless until it has them.
    setSelectedKey(result.key)
  }

  const removeByKey = (key: string) => {
    if (selectedKey === key) setSelectedKey(null)
    mutate(removeBlock(blocks, key))
  }

  const duplicateByKey = (key: string) => {
    const result = duplicateBlock(blocks, key)
    if (!result.key) return
    mutate(result.blocks)
    setFlashKey(result.key)
    setSelectedKey(result.key)
  }

  /* ------------------------------------------------------------------------ */
  /* Drag and drop                                                            */
  /* ------------------------------------------------------------------------ */

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  /**
   * Which drop target the pointer means. The deepest one wins: a block inside
   * a column beats the column, which beats the columns block around it. A
   * block that only belongs on the page (opening, footer, columns) only sees
   * page-level targets, so a columns block can never land inside itself.
   */
  const collision: CollisionDetection = useCallback((args) => {
    const activeId = String(args.active.id)
    const active = findBlock(blocksRef.current, activeId)
    const rootOnly = active ? Boolean(BLOCK_CATALOGUE[active.id].rootOnly) : false

    const candidates = args.droppableContainers.filter((droppable) => {
      if (String(droppable.id) === activeId) return false
      const target = droppable.data.current as { container?: string } | undefined
      if (!target?.container) return false
      if (rootOnly && target.container !== ROOT_CONTAINER) return false
      if (target.container.startsWith(`${activeId}::`)) return false
      return true
    })

    const rank = (id: string | number) => {
      const target = candidates.find((droppable) => droppable.id === id)?.data.current as
        | { kind?: string; container?: string }
        | undefined
      if (target?.kind === 'block' && target.container !== ROOT_CONTAINER) return 0
      if (target?.kind === 'zone') return 1
      return 2
    }

    const within = pointerWithin({ ...args, droppableContainers: candidates })
    if (within.length) return [...within].sort((a, b) => rank(a.id) - rank(b.id))

    return closestCenter({
      ...args,
      droppableContainers: candidates.filter(
        (droppable) =>
          (droppable.data.current as { container?: string } | undefined)?.container ===
          ROOT_CONTAINER,
      ),
    })
  }, [])

  const updateDrop = (next: DropState) => {
    const current = dropRef.current
    const same =
      (current === null && next === null) ||
      (current?.kind === 'block' &&
        next?.kind === 'block' &&
        current.key === next.key &&
        current.position === next.position) ||
      (current?.kind === 'zone' && next?.kind === 'zone' && current.container === next.container)
    if (same) return
    dropRef.current = next
    setDrop(next)
  }

  const onDragStart = (event: DragStartEvent) => {
    setActiveKey(String(event.active.id))
    setAdding(null)
  }

  const onDragMove = (event: DragMoveEvent) => {
    const over = event.over
    if (!over) return updateDrop(null)
    const target = over.data.current as { kind?: string; container?: string } | undefined
    if (target?.kind === 'zone' && target.container) {
      return updateDrop({ kind: 'zone', container: target.container })
    }
    // Above or below the middle of the block under the pointer decides which
    // side of it the dragged block lands.
    const start = event.activatorEvent as PointerEvent
    const pointerY = (start?.clientY ?? 0) + event.delta.y
    const middle = over.rect.top + over.rect.height / 2
    updateDrop({ kind: 'block', key: String(over.id), position: pointerY < middle ? 'before' : 'after' })
  }

  const endDrag = () => {
    setActiveKey(null)
    dropRef.current = null
    setDrop(null)
  }

  const onDragEnd = (event: DragEndEvent) => {
    const target = dropRef.current
    const active = String(event.active.id)
    endDrag()
    if (!target) return

    if (target.kind === 'zone') {
      const list = getContainer(blocks, target.container)
      if (list) mutate(moveBlockTo(blocks, active, target.container, list.length))
      return
    }
    if (target.key === active) return
    const at = locateBlock(blocks, target.key)
    if (!at) return
    mutate(moveBlockTo(blocks, active, at.container, at.index + (target.position === 'after' ? 1 : 0)))
  }

  const activeSpec = activeKey ? findBlock(blocks, activeKey) : null
  const selectedSpec = selectedKey ? findBlock(blocks, selectedKey) : null
  const showSettings = editing && Boolean(selectedSpec)

  /* ------------------------------------------------------------------------ */
  /* Render                                                                   */
  /* ------------------------------------------------------------------------ */

  const page = (
    <PublicProjectPageView
      data={previewData}
      theme={theme}
      blocks={blocks}
      fontClassName={fontClassName}
      wrapBlock={
        editing
          ? (spec, node) => {
              const key = spec.key as string
              const at = locateBlock(blocks, key)
              return (
                <EditableBlock
                  spec={spec}
                  container={at?.container ?? ROOT_CONTAINER}
                  index={at?.index ?? 0}
                  total={at?.length ?? 1}
                  drop={drop?.kind === 'block' && drop.key === key ? drop.position : null}
                  selected={selectedKey === key}
                  flash={flashKey === key}
                  onSelect={(next) => {
                    setSelectedKey(next)
                    setAdding(null)
                  }}
                  onMove={(moveKey, offset) => mutate(moveBlock(blocks, moveKey, offset))}
                  onRemove={removeByKey}
                  onDuplicate={BLOCK_CATALOGUE[spec.id].repeatable ? duplicateByKey : null}
                  onAddAfter={(afterKey) => {
                    const place = locateBlock(blocks, afterKey)
                    if (!place) return
                    setAdding({
                      target: { container: place.container, index: place.index + 1 },
                      where: `It goes below ${BLOCK_CATALOGUE[spec.id].label}.`,
                    })
                  }}
                >
                  {node}
                </EditableBlock>
              )
            }
          : undefined
      }
      wrapColumn={
        editing
          ? (section, column, children) => {
              const id = columnContainerId(section.key as string, column)
              const list = section.columns?.[column] ?? []
              return (
                <ColumnZone
                  id={id}
                  empty={list.length === 0}
                  active={drop?.kind === 'zone' && drop.container === id}
                  onAdd={() =>
                    setAdding({
                      target: { container: id, index: list.length },
                      where: `It goes into column ${column + 1}.`,
                    })
                  }
                >
                  {children}
                </ColumnZone>
              )
            }
          : undefined
      }
    />
  )

  return (
    <>
      <div ref={barRef} className="sticky top-0 z-40 bg-[#15201b] text-[0.8125rem] text-[#f4f6f4]">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-3">
          {editing ? (
            <>
              <span className="flex items-center gap-2 font-semibold">
                <Layers size={14} />
                Arranging {theme.label}
              </span>
              <span className="text-[#9fb0a4]">
                {totalBlocks} blocks
                {dirty ? ' · unsaved changes' : ''}
              </span>

              {status ? (
                <span className={status.kind === 'ok' ? 'text-[#8fd5a6]' : 'text-[#f1a8a8]'}>
                  {status.text}
                </span>
              ) : null}

              <div className="ml-auto flex flex-wrap items-center gap-2">
                <BarButton
                  onClick={() => dispatch({ type: 'undo' })}
                  disabled={!history.past.length}
                  label="Undo (Ctrl or Cmd + Z)"
                >
                  <Undo2 size={13} />
                </BarButton>
                <BarButton
                  onClick={() => dispatch({ type: 'redo' })}
                  disabled={!history.future.length}
                  label="Redo (Shift + Ctrl or Cmd + Z)"
                >
                  <Redo2 size={13} />
                </BarButton>
                <BarButton
                  onClick={() =>
                    setAdding((open) =>
                      open
                        ? null
                        : {
                            target: null,
                            where: selectedSpec
                              ? `It goes after ${BLOCK_CATALOGUE[selectedSpec.id].label}.`
                              : 'It lands above the footer.',
                          },
                    )
                  }
                  active={Boolean(adding)}
                >
                  <Plus size={13} />
                  Add a block
                </BarButton>
                <BarButton
                  onClick={() => {
                    setSelectedKey(null)
                    mutate(defaultLayout(theme))
                  }}
                  disabled={matchesDefault(theme, blocks)}
                >
                  <RotateCcw size={13} />
                  Theme default
                </BarButton>
                <BarButton onClick={leaveEditing}>Done</BarButton>
                <BarButton primary disabled={!dirty || saving} onClick={handleSave}>
                  {saving ? <Loader2 size={13} className="animate-spin" /> : null}
                  Save layout
                </BarButton>
              </div>
            </>
          ) : (
            <>
              <span className="font-semibold">Theme preview</span>
              <nav className="flex flex-wrap gap-2" aria-label="Themes">
                {Object.values(THEMES).map((option) => {
                  const active = option.id === theme.id
                  return (
                    <Link
                      key={option.id}
                      href={`/preview/${projectUid}/${option.id}`}
                      className="inline-flex min-h-[36px] items-center rounded-full px-3.5 py-1.5 no-underline"
                      style={
                        active
                          ? { background: '#f4f6f4', color: '#15201b', fontWeight: 600 }
                          : { border: '1px solid #3b4c43', color: '#cfdbd1' }
                      }
                    >
                      {option.label}
                      {option.id === data.preview?.savedTheme
                        ? data.preview.enabled
                          ? ' (live)'
                          : ' (chosen)'
                        : ''}
                    </Link>
                  )
                })}
              </nav>

              <div className="ml-auto flex flex-wrap items-center gap-4">
                {status ? (
                  <span className={status.kind === 'ok' ? 'text-[#8fd5a6]' : 'text-[#f1a8a8]'}>
                    {status.text}
                  </span>
                ) : null}
                <BarButton primary onClick={() => setEditing(true)}>
                  <Layers size={13} />
                  Edit page
                </BarButton>
                <span className="flex items-center gap-1.5 text-[#9fb0a4]">
                  <Lock size={12} />
                  Only visible to you. Not indexed.
                </span>
              </div>
            </>
          )}
        </div>

        {confirmDiscard ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-[#3b4c43] bg-[#2a1d1d] px-5 py-2.5">
            <span>You have unsaved changes to this layout.</span>
            <div className="ml-auto flex gap-2">
              <BarButton onClick={() => setConfirmDiscard(false)}>Keep editing</BarButton>
              <BarButton onClick={discard}>Discard them</BarButton>
            </div>
          </div>
        ) : null}

        {editing && adding ? (
          <AddBlockPanel
            blocks={blocks}
            where={adding.where}
            intoColumn={Boolean(adding.target && adding.target.container !== ROOT_CONTAINER)}
            onAdd={addBlockOfType}
            onClose={() => setAdding(null)}
          />
        ) : null}
      </div>

      {editing ? (
        <div
          style={showSettings ? { paddingRight: SETTINGS_WIDTH } : undefined}
          className="max-sm:!pr-0"
          onClick={() => setSelectedKey(null)}
        >
          <DndContext
            sensors={sensors}
            collisionDetection={collision}
            onDragStart={onDragStart}
            onDragMove={onDragMove}
            onDragEnd={onDragEnd}
            onDragCancel={endDrag}
          >
            {page}

            <DragOverlay dropAnimation={null}>
              {activeSpec ? (
                <span className="inline-flex items-center gap-2 rounded-full bg-[#15201b] px-3.5 py-2 text-[0.8125rem] font-medium text-[#f4f6f4] shadow-lg">
                  <GripVertical size={14} />
                  {BLOCK_CATALOGUE[activeSpec.id].label}
                </span>
              ) : null}
            </DragOverlay>
          </DndContext>
        </div>
      ) : (
        page
      )}

      {showSettings && selectedSpec ? (
        <div
          className="fixed bottom-0 right-0 z-30 w-full shadow-[-8px_0_24px_rgba(0,0,0,0.08)] sm:w-[380px]"
          style={{ top: barHeight }}
        >
          <div className="h-full">
            <Inspector
              key={selectedSpec.key}
              spec={selectedSpec}
              theme={theme}
              brandColors={brandColors}
              accessToken={accessToken}
              projectUid={projectUid}
              onChange={(changes, coalesce) =>
                mutate(updateBlock(blocksRef.current, selectedSpec.key as string, changes), coalesce)
              }
              onClose={() => setSelectedKey(null)}
              onDuplicate={
                BLOCK_CATALOGUE[selectedSpec.id].repeatable
                  ? () => duplicateByKey(selectedSpec.key as string)
                  : null
              }
              onRemove={() => removeByKey(selectedSpec.key as string)}
              onPhotosKnown={rememberPhotos}
            />
          </div>
        </div>
      ) : null}
    </>
  )
}

function BarButton({
  children,
  onClick,
  disabled,
  primary,
  active,
  label,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  primary?: boolean
  active?: boolean
  label?: string
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={label}
      aria-label={label}
      className={[
        'inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[0.8125rem] font-medium',
        primary
          ? 'bg-[#f4f6f4] text-[#15201b] hover:bg-white'
          : 'border border-[#3b4c43] text-[#cfdbd1] hover:border-[#6f8a79]',
        active ? 'border-[#6f8a79] bg-[#223029]' : '',
        disabled ? 'cursor-not-allowed opacity-45 hover:bg-transparent' : '',
      ].join(' ')}
    >
      {children}
    </button>
  )
}
