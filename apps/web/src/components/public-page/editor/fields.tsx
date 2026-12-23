'use client'

import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, Bold, ImagePlus, Italic, Link2, List, Loader2, Plus, Trash2, X } from 'lucide-react'
import { cdnUrl } from '@/lib/cdn'
import { isHexColor } from '../style'
import { PUBLIC_PAGE_ITEMS_MAX, isPublicPageImage } from '../types'
import type { PublicPageContentItem } from '../types'
import { PUBLIC_PAGE_IMAGE_ACCEPT, uploadPublicPageImage } from '../uploadImage'

/**
 * Small form controls for the settings panel. Plain elements styled to match
 * the rest of the editor chrome, so the panel reads as a tool and never as
 * part of the page being edited.
 */

const INPUT =
  'h-8 w-full rounded-[6px] border border-slate-300 bg-white px-2.5 text-[0.8125rem] text-slate-900 outline-none focus:border-slate-500'

export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[0.75rem] font-medium text-slate-700">{label}</span>
      {children}
      {hint ? <span className="text-[0.6875rem] leading-snug text-slate-500">{hint}</span> : null}
    </label>
  )
}

export function FieldGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-slate-200 px-4 py-4 last:border-b-0">
      <h3 className="m-0 text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-slate-500">
        {title}
      </h3>
      {children}
    </section>
  )
}

export function TextInput({
  value,
  onChange,
  placeholder,
  maxLength,
  type = 'text',
}: {
  value: string | undefined
  onChange: (value: string) => void
  placeholder?: string
  maxLength?: number
  type?: 'text' | 'url' | 'email' | 'tel'
}) {
  return (
    <input
      type={type}
      value={value ?? ''}
      placeholder={placeholder}
      maxLength={maxLength}
      onChange={(event) => onChange(event.target.value)}
      className={INPUT}
    />
  )
}

export function TextArea({
  value,
  onChange,
  placeholder,
  maxLength,
  rows = 4,
}: {
  value: string | undefined
  onChange: (value: string) => void
  placeholder?: string
  maxLength?: number
  rows?: number
}) {
  return (
    <textarea
      value={value ?? ''}
      rows={rows}
      placeholder={placeholder}
      maxLength={maxLength}
      onChange={(event) => onChange(event.target.value)}
      className="resize-y rounded-[6px] border border-slate-300 bg-white p-2.5 text-[0.8125rem] leading-relaxed text-slate-900 outline-none focus:border-slate-500"
    />
  )
}

/**
 * A textarea with buttons that wrap the selection in the markdown the page
 * understands. The buttons only insert characters; there is no hidden format.
 */
export function RichTextArea({
  value,
  onChange,
  maxLength,
  rows = 6,
  placeholder,
}: {
  value: string | undefined
  onChange: (value: string) => void
  maxLength?: number
  rows?: number
  placeholder?: string
}) {
  const area = useRef<HTMLTextAreaElement>(null)
  const text = value ?? ''

  const wrap = (before: string, after: string, fallback: string) => {
    const el = area.current
    if (!el) return
    const start = el.selectionStart
    const end = el.selectionEnd
    const picked = text.slice(start, end) || fallback
    const next = text.slice(0, start) + before + picked + after + text.slice(end)
    onChange(maxLength ? next.slice(0, maxLength) : next)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + before.length, start + before.length + picked.length)
    })
  }

  const list = () => {
    const el = area.current
    if (!el) return
    const start = text.lastIndexOf('\n', el.selectionStart - 1) + 1
    const next = `${text.slice(0, start)}- ${text.slice(start)}`
    onChange(maxLength ? next.slice(0, maxLength) : next)
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-[6px] border border-slate-300 bg-white focus-within:border-slate-500">
      <div className="flex gap-0.5 border-b border-slate-200 bg-slate-50 p-1">
        <MiniButton label="Bold" onClick={() => wrap('**', '**', 'bold text')}>
          <Bold size={13} />
        </MiniButton>
        <MiniButton label="Italic" onClick={() => wrap('*', '*', 'italic text')}>
          <Italic size={13} />
        </MiniButton>
        <MiniButton label="Link" onClick={() => wrap('[', '](https://)', 'link text')}>
          <Link2 size={13} />
        </MiniButton>
        <MiniButton label="List item" onClick={list}>
          <List size={13} />
        </MiniButton>
      </div>
      <textarea
        ref={area}
        value={text}
        rows={rows}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
        className="resize-y border-0 p-2.5 text-[0.8125rem] leading-relaxed text-slate-900 outline-none"
      />
    </div>
  )
}

function MiniButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="flex h-7 w-7 items-center justify-center rounded-[5px] text-slate-600 hover:bg-slate-200"
    >
      {children}
    </button>
  )
}

export function Select<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T | undefined
  options: Array<{ id: T; label: string }>
  onChange: (value: T) => void
}) {
  return (
    <select
      value={value ?? options[0]?.id}
      onChange={(event) => onChange(event.target.value as T)}
      className={INPUT}
    >
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

/** A row of buttons for a small set of choices. `undefined` is allowed as an option id via ''. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T | undefined
  options: Array<{ id: T; label: ReactNode; title?: string }>
  onChange: (value: T) => void
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-[7px] bg-slate-100 p-1">
      {options.map((option) => {
        const active = option.id === value
        return (
          <button
            key={option.id}
            type="button"
            title={option.title}
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={[
              'flex h-7 flex-1 items-center justify-center gap-1 rounded-[5px] px-2 text-[0.75rem] font-medium',
              active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900',
            ].join(' ')}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

/** A range slider with its value, and a reset when one is set. */
export function Slider({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit = 'px',
  placeholder = 'Theme',
  fallback,
}: {
  label: string
  value: number | undefined
  onChange: (value: number | undefined) => void
  min: number
  max: number
  step?: number
  unit?: string
  /** Shown when no value is set. */
  placeholder?: string
  /** Where the knob sits when no value is set. Defaults to `min`. */
  fallback?: number
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="text-[0.75rem] font-medium text-slate-700">{label}</span>
        <span className="flex items-center gap-1 text-[0.6875rem] text-slate-500">
          {value === undefined ? placeholder : `${value}${unit}`}
          {value !== undefined ? (
            <button
              type="button"
              aria-label={`Reset ${label}`}
              onClick={() => onChange(undefined)}
              className="flex h-4 w-4 items-center justify-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700"
            >
              <X size={11} />
            </button>
          ) : null}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value ?? fallback ?? min}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-emerald-700"
        aria-label={label}
      />
    </div>
  )
}

/**
 * Colour picker plus a hex box and swatches from the theme. Only full hex
 * values are passed up, so a half-typed colour never reaches the page.
 */
export function ColorField({
  label,
  value,
  onChange,
  swatches,
}: {
  label: string
  value: string | undefined
  onChange: (value: string | undefined) => void
  swatches: string[]
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? value ?? ''

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[0.75rem] font-medium text-slate-700">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={isHexColor(value) && value.length === 7 ? value : '#ffffff'}
          onChange={(event) => {
            setDraft(null)
            onChange(event.target.value)
          }}
          aria-label={`${label} colour`}
          className="h-8 w-9 shrink-0 cursor-pointer rounded-[6px] border border-slate-300 bg-white p-0.5"
        />
        <input
          type="text"
          value={shown}
          placeholder="Theme"
          maxLength={9}
          onChange={(event) => {
            const next = event.target.value.trim()
            setDraft(next)
            if (!next) onChange(undefined)
            else if (isHexColor(next)) onChange(next)
          }}
          onBlur={() => setDraft(null)}
          className={`${INPUT} font-mono`}
        />
        {value ? (
          <button
            type="button"
            aria-label={`Clear ${label}`}
            onClick={() => {
              setDraft(null)
              onChange(undefined)
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] text-slate-500 hover:bg-slate-100"
          >
            <X size={14} />
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {swatches.map((swatch) => (
          <button
            key={swatch}
            type="button"
            title={swatch}
            aria-label={`Use ${swatch}`}
            onClick={() => onChange(swatch)}
            className={`h-5 w-5 rounded-full border ${value === swatch ? 'border-slate-900 ring-2 ring-slate-300' : 'border-slate-300'}`}
            style={{ background: swatch }}
          />
        ))}
      </div>
    </div>
  )
}

/** Uploads one image and passes up its stored filename. */
export function ImageField({
  value,
  onChange,
  accessToken,
  compact,
}: {
  value: string | undefined
  onChange: (value: string | undefined) => void
  accessToken: string
  compact?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // An upload takes seconds, and people keep typing meanwhile. The handler from
  // the moment it started would put back the block as it was then.
  const latestOnChange = useRef(onChange)
  latestOnChange.current = onChange
  const image = isPublicPageImage(value) ? value : null
  const preview = image ? cdnUrl('project', image) : null

  const choose = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    setError(null)
    try {
      const uploaded = await uploadPublicPageImage(accessToken, file)
      latestOnChange.current(uploaded)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The upload failed. Try again.')
    } finally {
      setUploading(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2.5">
        <div
          className={`flex shrink-0 items-center justify-center overflow-hidden rounded-[6px] border border-slate-200 bg-slate-50 ${compact ? 'h-10 w-14' : 'h-16 w-24'}`}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- CDN host is not in the Next image allowlist
            <img src={preview} alt="" className="h-full w-full object-cover" />
          ) : (
            <ImagePlus size={16} className="text-slate-400" />
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept={PUBLIC_PAGE_IMAGE_ACCEPT}
          className="sr-only"
          onChange={(event) => choose(event.target.files?.[0])}
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => input.current?.click()}
          className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-slate-300 bg-white px-2.5 text-[0.75rem] font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
        >
          {uploading ? <Loader2 size={13} className="animate-spin" /> : <ImagePlus size={13} />}
          {uploading ? 'Uploading' : image ? 'Replace' : 'Upload'}
        </button>
        {image ? (
          <button
            type="button"
            aria-label="Remove image"
            onClick={() => onChange(undefined)}
            className="flex h-8 w-8 items-center justify-center rounded-[6px] text-slate-500 hover:bg-red-50 hover:text-red-700"
          >
            <Trash2 size={13} />
          </button>
        ) : null}
      </div>
      {error ? <p className="m-0 text-[0.6875rem] text-red-700">{error}</p> : null}
    </div>
  )
}

/**
 * Edits a list of entries (gallery photos, questions, logos). Each entry is
 * a small card; the `render` prop draws its fields.
 */
export function ItemsEditor({
  items,
  onChange,
  newItem,
  addLabel,
  render,
}: {
  items: PublicPageContentItem[]
  onChange: (items: PublicPageContentItem[]) => void
  newItem: () => PublicPageContentItem
  addLabel: string
  render: (item: PublicPageContentItem, update: (changes: Partial<PublicPageContentItem>) => void) => ReactNode
}) {
  const move = (index: number, offset: number) => {
    const to = index + offset
    if (to < 0 || to >= items.length) return
    const next = [...items]
    const [moved] = next.splice(index, 1)
    next.splice(to, 0, moved)
    onChange(next)
  }

  return (
    <div className="flex flex-col gap-2">
      {items.map((item, index) => (
        <div key={item.key} className="flex flex-col gap-2 rounded-[8px] border border-slate-200 bg-slate-50 p-2.5">
          <div className="flex items-center gap-1">
            <span className="text-[0.6875rem] font-semibold text-slate-500">{index + 1}</span>
            <div className="ml-auto flex gap-0.5">
              <MiniButton label="Move up" onClick={() => move(index, -1)}>
                <ArrowUp size={12} />
              </MiniButton>
              <MiniButton label="Move down" onClick={() => move(index, 1)}>
                <ArrowDown size={12} />
              </MiniButton>
              <MiniButton label="Remove" onClick={() => onChange(items.filter((entry) => entry.key !== item.key))}>
                <Trash2 size={12} />
              </MiniButton>
            </div>
          </div>
          {render(item, (changes) =>
            onChange(items.map((entry) => (entry.key === item.key ? { ...entry, ...changes } : entry))),
          )}
        </div>
      ))}
      <button
        type="button"
        disabled={items.length >= PUBLIC_PAGE_ITEMS_MAX}
        onClick={() => onChange([...items, newItem()])}
        className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[6px] border border-dashed border-slate-400 text-[0.75rem] font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus size={13} />
        {items.length >= PUBLIC_PAGE_ITEMS_MAX ? `Up to ${PUBLIC_PAGE_ITEMS_MAX}` : addLabel}
      </button>
    </div>
  )
}
