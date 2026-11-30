'use client'

import { useState } from 'react'
import { Plus, Search, X } from 'lucide-react'
import { BLOCK_CATEGORIES, CATALOGUE_LIST, flattenBlocks, usedOnceIds } from '../layout'
import type { BlockId, BlockSpec } from '../themes'
import { PUBLIC_PAGE_MAX_BLOCKS } from '../types'

/**
 * Everything that can be added to this page, grouped by kind.
 *
 * The same catalogue for all four themes: a theme's block list is a starting
 * point, not a boundary. A project block already on the page is shown greyed
 * rather than hidden, so the list stays in the same order every time and
 * "where did Species go" never comes up. Blocks that only make sense on the
 * page itself (opening, footer, columns) are greyed when adding into a column.
 */
export function AddBlockPanel({
  blocks,
  where,
  intoColumn,
  onAdd,
  onClose,
}: {
  blocks: BlockSpec[]
  /** Plain words for where the block will land. */
  where: string
  intoColumn: boolean
  onAdd: (id: BlockId) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const used = usedOnceIds(blocks)
  const atLimit = flattenBlocks(blocks).length >= PUBLIC_PAGE_MAX_BLOCKS
  const q = query.trim().toLowerCase()
  const matches = CATALOGUE_LIST.filter(
    (definition) =>
      !q ||
      definition.label.toLowerCase().includes(q) ||
      definition.description.toLowerCase().includes(q),
  )

  return (
    <div className="max-h-[60vh] overflow-y-auto border-t border-slate-700 bg-[#1b2a22] px-5 py-4 text-[#e8efe9]">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="m-0 text-[0.8125rem] font-semibold">Add a block</h2>
        <span className="text-[0.6875rem] text-[#9fb0a4]">
          {atLimit
            ? `A page can hold ${PUBLIC_PAGE_MAX_BLOCKS} blocks. Remove one first.`
            : `${where} You can drag it anywhere after.`}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <label className="flex h-8 items-center gap-1.5 rounded-[6px] border border-[#3b4c43] px-2">
            <Search size={13} className="text-[#9fb0a4]" />
            <input
              type="search"
              value={query}
              autoFocus
              placeholder="Find a block"
              onChange={(event) => setQuery(event.target.value)}
              className="w-36 bg-transparent text-[0.75rem] text-[#e8efe9] outline-none placeholder:text-[#6f8a79]"
            />
          </label>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-7 w-7 items-center justify-center rounded-[6px] text-[#9fb0a4] hover:bg-[#2a3b31]"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {BLOCK_CATEGORIES.map((category) => {
        const list = matches.filter((definition) => definition.category === category.id)
        if (!list.length) return null
        return (
          <section key={category.id} className="mb-4 last:mb-0">
            <h3 className="m-0 mb-2 text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-[#9fb0a4]">
              {category.label}
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {list.map((definition) => {
                const already = used.has(definition.id)
                const notHere = intoColumn && Boolean(definition.rootOnly)
                const disabled = already || atLimit || notHere

                return (
                  <button
                    key={definition.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => onAdd(definition.id)}
                    className={[
                      'flex items-start gap-2.5 rounded-[8px] border p-2.5 text-left',
                      disabled
                        ? 'cursor-not-allowed border-[#2a3b31] opacity-45'
                        : 'border-[#3b4c43] hover:border-[#6f8a79] hover:bg-[#223029]',
                    ].join(' ')}
                  >
                    <Plus size={14} className="mt-0.5 shrink-0 text-[#9fb0a4]" />
                    <span className="min-w-0">
                      <span className="block text-[0.8125rem] font-medium">
                        {definition.label}
                        {already ? <span className="ml-1.5 text-[#9fb0a4]">on the page</span> : null}
                        {notHere && !already ? (
                          <span className="ml-1.5 text-[#9fb0a4]">page only</span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-[0.6875rem] leading-snug text-[#9fb0a4]">
                        {definition.description}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}

      {!matches.length ? (
        <p className="m-0 text-[0.75rem] text-[#9fb0a4]">No block matches “{query}”.</p>
      ) : null}
    </div>
  )
}
