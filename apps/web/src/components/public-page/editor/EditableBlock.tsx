'use client'

import type { ReactNode } from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import {
  ChevronDown,
  ChevronUp,
  Copy,
  EyeOff,
  GripVertical,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react'
import { BLOCK_CATALOGUE, emptyReason } from '../layout'
import type { BlockSpec } from '../themes'

export type DropPosition = 'before' | 'after'

/**
 * One block on the page, with its handles.
 *
 * The real block renders underneath, untouched. That is the point of editing
 * on the preview rather than in a list of names: what someone arranges is the
 * page itself, at the size a visitor sees it.
 *
 * Deliberate choices in here:
 *
 *  - **A block's own content takes no pointer events while editing.** A map
 *    that pans under the cursor, or a link that navigates away mid-drag, makes
 *    arranging feel broken. Clicking anywhere on the block selects it instead.
 *    The one exception is a columns block, whose columns hold other editable
 *    blocks that must stay clickable.
 *  - **Nothing moves during a drag.** These blocks are hundreds of pixels
 *    tall, so shuffling them under the pointer is more disorienting than
 *    helpful. A line shows where the block will land, and the page reflows
 *    once, on drop.
 */
export function EditableBlock({
  spec,
  container,
  index,
  total,
  children,
  drop,
  selected,
  flash,
  onSelect,
  onMove,
  onRemove,
  onDuplicate,
  onAddAfter,
}: {
  spec: BlockSpec
  /** Which list the block sits in, for drop targeting. */
  container: string
  index: number
  total: number
  children: ReactNode
  drop: DropPosition | null
  selected: boolean
  /** Just added: the page scrolls here and this frame lights up briefly. */
  flash?: boolean
  onSelect: (key: string) => void
  onMove: (key: string, offset: number) => void
  onRemove: (key: string) => void
  onDuplicate: ((key: string) => void) | null
  onAddAfter: (key: string) => void
}) {
  const definition = BLOCK_CATALOGUE[spec.id]
  const key = spec.key as string
  const isColumns = spec.id === 'columns'
  const nested = container !== 'root'

  const drag = useDraggable({ id: key, data: { container } })
  const dropTarget = useDroppable({ id: key, data: { kind: 'block', container } })
  const empty = emptyReason(spec)
  const hidden = spec.style?.hideOn

  return (
    <div
      ref={dropTarget.setNodeRef}
      className="relative"
      data-pp-block={spec.id}
      data-pp-key={key}
      onClick={(event) => {
        event.stopPropagation()
        onSelect(key)
      }}
    >
      {drop === 'before' ? <DropLine /> : null}

      <div
        ref={drag.setNodeRef}
        className={[
          'group/block relative border transition-[border-color,box-shadow] duration-300',
          selected
            ? 'border-emerald-600 shadow-[0_0_0_2px_rgba(5,150,105,0.35)]'
            : flash
              ? 'border-emerald-500 shadow-[0_0_0_3px_rgba(5,150,105,0.35)]'
              : isColumns
                ? 'border-dashed border-sky-300'
                : 'border-dashed border-slate-300 hover:border-slate-500',
        ].join(' ')}
        style={{ opacity: drag.isDragging ? 0.35 : 1 }}
      >
        <div
          className={[
            'pp-editor-chrome flex items-center gap-1.5 border-b px-1.5 py-1 text-slate-700',
            isColumns ? 'border-sky-200 bg-sky-50' : 'border-slate-200 bg-slate-100',
            selected ? 'bg-emerald-50' : '',
          ].join(' ')}
        >
          <button
            type="button"
            {...drag.attributes}
            {...drag.listeners}
            aria-label={`Drag ${definition.label}`}
            onClick={(event) => event.stopPropagation()}
            className="flex h-7 w-7 shrink-0 cursor-grab items-center justify-center rounded-[6px] text-slate-500 hover:bg-slate-200 active:cursor-grabbing"
          >
            <GripVertical size={15} />
          </button>

          <span className="min-w-0 truncate text-xs font-semibold">{definition.label}</span>
          {definition.essential ? (
            <span className="text-[0.6875rem] text-slate-500">needed</span>
          ) : null}
          {hidden ? (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[0.625rem] font-medium text-amber-800"
              title={hidden === 'mobile' ? 'Hidden on phones' : 'Hidden on larger screens'}
            >
              <EyeOff size={10} />
              {hidden === 'mobile' ? 'Desktop only' : 'Phones only'}
            </span>
          ) : null}

          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <ToolButton label="Settings" active={selected} onClick={() => onSelect(key)}>
              <Settings2 size={14} />
            </ToolButton>
            {!nested ? (
              <ToolButton label="Add a block below" onClick={() => onAddAfter(key)}>
                <Plus size={14} />
              </ToolButton>
            ) : null}
            {onDuplicate ? (
              <ToolButton label="Duplicate" onClick={() => onDuplicate(key)}>
                <Copy size={13} />
              </ToolButton>
            ) : null}
            <ToolButton label="Move up" disabled={index === 0} onClick={() => onMove(key, -1)}>
              <ChevronUp size={15} />
            </ToolButton>
            <ToolButton
              label="Move down"
              disabled={index === total - 1}
              onClick={() => onMove(key, 1)}
            >
              <ChevronDown size={15} />
            </ToolButton>
            <ToolButton label="Remove this block" danger onClick={() => onRemove(key)}>
              <Trash2 size={14} />
            </ToolButton>
          </div>
        </div>

        {empty ? (
          <p className="pp-editor-chrome m-0 px-4 py-5 text-center text-xs text-slate-500">
            {empty} Until then this block is left out of the published page.
          </p>
        ) : null}

        {/* Inert while editing, except columns, whose children are editable blocks. */}
        <div className={isColumns ? '' : 'pointer-events-none select-none'}>{children}</div>
      </div>

      {drop === 'after' ? <DropLine /> : null}
    </div>
  )
}

/**
 * One column of a columns block while editing. It takes drops into its
 * empty space, and offers "Add" so a column can be filled without dragging.
 */
export function ColumnZone({
  id,
  empty,
  active,
  onAdd,
  children,
}: {
  id: string
  empty: boolean
  active: boolean
  onAdd: () => void
  children: ReactNode
}) {
  const { setNodeRef } = useDroppable({ id: `zone:${id}`, data: { kind: 'zone', container: id } })

  return (
    <div
      ref={setNodeRef}
      className={[
        'pp-col rounded-[6px] p-1.5 outline-dashed outline-1 transition-colors',
        active ? 'bg-emerald-50 outline-emerald-500' : 'outline-sky-200',
      ].join(' ')}
    >
      {children}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          onAdd()
        }}
        className={[
          'pp-editor-chrome flex items-center justify-center gap-1.5 rounded-[6px] border border-dashed text-[0.75rem] font-medium text-slate-500 hover:border-slate-500 hover:text-slate-800',
          empty ? 'min-h-[120px] border-slate-300' : 'h-9 border-transparent',
        ].join(' ')}
      >
        <Plus size={13} />
        {empty ? 'Add a block here, or drag one in' : 'Add'}
      </button>
    </div>
  )
}

function DropLine() {
  return <div className="pointer-events-none my-0.5 h-1 w-full rounded-full bg-emerald-600" aria-hidden />
}

function ToolButton({
  label,
  onClick,
  children,
  disabled,
  danger,
  active,
}: {
  label: string
  onClick: () => void
  children: ReactNode
  disabled?: boolean
  danger?: boolean
  active?: boolean
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
      className={[
        'flex h-7 w-7 items-center justify-center rounded-[6px] border border-transparent',
        disabled ? 'cursor-not-allowed text-slate-300' : 'text-slate-600 hover:bg-slate-200',
        danger && !disabled ? 'hover:bg-red-100 hover:text-red-700' : '',
        active ? 'border-emerald-300 bg-white text-emerald-700' : '',
      ].join(' ')}
    >
      {children}
    </button>
  )
}
