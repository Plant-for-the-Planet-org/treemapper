'use client'

import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Copy,
  Monitor,
  RotateCcw,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react'
import { STAT_METRIC_LABELS } from '../blocks/FigureBlocks'
import { BLOCK_CATALOGUE, newItemKey, ratioParts, setColumnRatio } from '../layout'
import { STYLE_LIMITS, isHexColor, sanitizeBlockStyle } from '../style'
import type { BlockSpec, ThemeConfig } from '../themes'
import {
  PUBLIC_PAGE_COLUMN_RATIOS,
  PUBLIC_PAGE_IMAGE_ALT_MAX,
  PUBLIC_PAGE_IMAGE_CAPTION_MAX,
  PUBLIC_PAGE_LABEL_MAX,
  PUBLIC_PAGE_SHORT_MAX,
  PUBLIC_PAGE_STAT_METRICS,
  PUBLIC_PAGE_TEXT_BODY_MAX,
  PUBLIC_PAGE_TEXT_HEADING_MAX,
  PUBLIC_PAGE_URL_MAX,
  safeHref,
  videoEmbedUrl,
} from '../types'
import type {
  PublicPageBlockContent,
  PublicPageBlockStyle,
  PublicPageColumnRatio,
  PublicPagePhoto,
} from '../types'
import {
  ColorField,
  Field,
  FieldGroup,
  ImageField,
  ItemsEditor,
  RichTextArea,
  Segmented,
  Select,
  Slider,
  TextArea,
  TextInput,
} from './fields'
import { PhotosBlockEditor } from './PhotosBlockEditor'

/**
 * The settings panel for the selected block: what it says (Content) and how
 * it looks (Style).
 *
 * Every change goes straight into the arrangement and shows on the page
 * beside it as it is made. Nothing is published until the layout is saved.
 * `onChange` takes a coalesce key so a run of keystrokes in one field is one
 * step in undo, not one step per letter.
 */
export function Inspector({
  spec,
  theme,
  brandColors,
  accessToken,
  projectUid,
  onChange,
  onClose,
  onDuplicate,
  onRemove,
  onPhotosKnown,
}: {
  spec: BlockSpec
  theme: ThemeConfig
  brandColors: string[]
  accessToken: string
  projectUid: string
  onChange: (changes: Partial<BlockSpec>, coalesce?: string) => void
  onClose: () => void
  onDuplicate: (() => void) | null
  onRemove: () => void
  onPhotosKnown: (photos: PublicPagePhoto[]) => void
}) {
  const [tab, setTab] = useState<'content' | 'style'>('content')
  const definition = BLOCK_CATALOGUE[spec.id]
  const content = spec.content ?? {}

  const setContent = (changes: Partial<PublicPageBlockContent>, field?: string) =>
    onChange({ content: { ...content, ...changes } }, field ? `${spec.key}:c:${field}` : undefined)

  const setStyle = (changes: Partial<PublicPageBlockStyle>, field?: string) => {
    const next = { ...(spec.style ?? {}), ...changes }
    onChange(
      { style: sanitizeBlockStyle(next) ?? undefined },
      field ? `${spec.key}:s:${field}` : undefined,
    )
  }

  const swatches = Array.from(
    new Set(
      [
        ...brandColors,
        theme.tokens['--pp-bg'],
        theme.tokens['--pp-surface'],
        theme.tokens['--pp-accent'],
        theme.tokens['--pp-accent-soft'],
        theme.tokens['--pp-ink'],
        theme.tokens['--pp-inverse-bg'],
        theme.tokens['--pp-highlight'],
        '#ffffff',
        '#000000',
      ].filter((color): color is string => isHexColor(color)),
    ),
  )

  return (
    <aside
      className="pp-editor-chrome flex h-full flex-col border-l border-slate-200 bg-white text-slate-800"
      aria-label={`${definition.label} settings`}
    >
      <header className="flex items-start gap-2 border-b border-slate-200 px-4 py-3">
        <div className="min-w-0">
          <h2 className="m-0 text-[0.875rem] font-semibold">{definition.label}</h2>
          <p className="m-0 mt-0.5 text-[0.6875rem] leading-snug text-slate-500">
            {definition.description}
          </p>
        </div>
        <div className="ml-auto flex shrink-0 gap-0.5">
          {onDuplicate ? (
            <IconButton label="Duplicate" onClick={onDuplicate}>
              <Copy size={14} />
            </IconButton>
          ) : null}
          <IconButton label="Remove" onClick={onRemove} danger>
            <Trash2 size={14} />
          </IconButton>
          <IconButton label="Close settings" onClick={onClose}>
            <X size={15} />
          </IconButton>
        </div>
      </header>

      <div className="px-4 pt-3">
        <Segmented
          value={tab}
          onChange={(next) => setTab(next as 'content' | 'style')}
          options={[
            { id: 'content', label: 'Content' },
            { id: 'style', label: 'Style' },
          ]}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'content' ? (
          <>
            {definition.variants.length > 1 ? (
              <FieldGroup title="Look">
                <Segmented
                  value={spec.variant ?? definition.variants[0].id}
                  onChange={(variant) => onChange({ variant })}
                  options={definition.variants.map((variant) => ({
                    id: variant.id,
                    label: variant.label,
                  }))}
                />
              </FieldGroup>
            ) : null}
            <ContentFields
              spec={spec}
              content={content}
              setContent={setContent}
              onChange={onChange}
              accessToken={accessToken}
              projectUid={projectUid}
              onPhotosKnown={onPhotosKnown}
              onClose={onClose}
            />
          </>
        ) : (
          <StyleFields
            style={spec.style ?? {}}
            setStyle={setStyle}
            reset={() => onChange({ style: undefined })}
            swatches={swatches}
            accessToken={accessToken}
          />
        )}
      </div>
    </aside>
  )
}

function ContentFields({
  spec,
  content,
  setContent,
  onChange,
  accessToken,
  projectUid,
  onPhotosKnown,
  onClose,
}: {
  spec: BlockSpec
  content: PublicPageBlockContent
  setContent: (changes: Partial<PublicPageBlockContent>, field?: string) => void
  onChange: (changes: Partial<BlockSpec>, coalesce?: string) => void
  accessToken: string
  projectUid: string
  onPhotosKnown: (photos: PublicPagePhoto[]) => void
  onClose: () => void
}) {
  const publicNote = (
    <p className="m-0 text-[0.6875rem] leading-snug text-slate-500">
      Published to anyone with the link once you save the layout.
    </p>
  )

  const linkHint = (value: string | undefined) =>
    value?.trim() && !safeHref(value)
      ? 'Use a full address starting with https://, a mailto: or tel: link, or #anchor.'
      : 'A web address, mailto:, tel:, or #anchor to jump to a block on this page.'

  switch (spec.id) {
    case 'columns': {
      const parts = ratioParts(content.ratio)
      return (
        <FieldGroup title="Columns">
          <div className="grid grid-cols-4 gap-1.5">
            {PUBLIC_PAGE_COLUMN_RATIOS.map((ratio) => (
              <button
                key={ratio}
                type="button"
                title={ratio.replaceAll('-', ' : ')}
                aria-pressed={(content.ratio ?? '1-1') === ratio}
                onClick={() => onChange(setColumnRatio(spec, ratio as PublicPageColumnRatio))}
                className={[
                  'flex h-9 gap-0.5 rounded-[6px] border p-1',
                  (content.ratio ?? '1-1') === ratio
                    ? 'border-emerald-600 bg-emerald-50'
                    : 'border-slate-300 hover:border-slate-500',
                ].join(' ')}
              >
                {ratio.split('-').map((part, index) => (
                  <span
                    key={index}
                    className="rounded-[2px] bg-slate-400"
                    style={{ flexGrow: Number(part) }}
                  />
                ))}
              </button>
            ))}
          </div>
          <p className="m-0 text-[0.6875rem] text-slate-500">
            {parts.length} columns. Removing a column moves its blocks into the last one. On
            phones the columns stack.
          </p>
          <Slider
            label="Space between"
            value={content.gap}
            min={0}
            max={120}
            placeholder="32px"
            fallback={32}
            onChange={(gap) => setContent({ gap }, 'gap')}
          />
          <Field label="Line up">
            <Segmented
              value={content.valign ?? 'start'}
              onChange={(valign) => setContent({ valign })}
              options={[
                { id: 'start', label: 'Top' },
                { id: 'center', label: 'Middle' },
                { id: 'end', label: 'Bottom' },
              ]}
            />
          </Field>
        </FieldGroup>
      )
    }

    case 'text':
      return (
        <FieldGroup title="Words">
          <Field label="Heading">
            <TextInput value={content.heading} maxLength={PUBLIC_PAGE_TEXT_HEADING_MAX} onChange={(heading) => setContent({ heading }, 'heading')} />
          </Field>
          <Field label="Text" hint="Plain text. A blank line starts a new paragraph.">
            <TextArea value={content.body} rows={7} maxLength={PUBLIC_PAGE_TEXT_BODY_MAX} onChange={(body) => setContent({ body }, 'body')} />
          </Field>
          {publicNote}
        </FieldGroup>
      )

    case 'heading':
      return (
        <FieldGroup title="Heading">
          <Field label="Text">
            <TextInput value={content.heading} maxLength={PUBLIC_PAGE_TEXT_HEADING_MAX} onChange={(heading) => setContent({ heading }, 'heading')} />
          </Field>
          <Field label="Level" hint="Use one level 1 heading per page at most. It helps search and screen readers.">
            <Segmented
              value={String(content.level ?? 2) as '1' | '2' | '3'}
              onChange={(level) => setContent({ level: Number(level) })}
              options={[
                { id: '1', label: 'H1' },
                { id: '2', label: 'H2' },
                { id: '3', label: 'H3' },
              ]}
            />
          </Field>
        </FieldGroup>
      )

    case 'richText':
      return (
        <FieldGroup title="Text">
          <RichTextArea value={content.body} rows={10} maxLength={PUBLIC_PAGE_TEXT_BODY_MAX} onChange={(body) => setContent({ body }, 'body')} />
          <p className="m-0 text-[0.6875rem] leading-snug text-slate-500">
            **bold**, *italic*, [text](https://link), and lines starting with &quot;- &quot; for a
            list. A blank line starts a new paragraph.
          </p>
          {publicNote}
        </FieldGroup>
      )

    case 'button':
      return (
        <FieldGroup title="Button">
          <Field label="Label">
            <TextInput value={content.label} maxLength={PUBLIC_PAGE_LABEL_MAX} placeholder="Donate now" onChange={(label) => setContent({ label }, 'label')} />
          </Field>
          <Field label="Link" hint={linkHint(content.url)}>
            <TextInput type="url" value={content.url} maxLength={PUBLIC_PAGE_URL_MAX} placeholder="https://" onChange={(url) => setContent({ url }, 'url')} />
          </Field>
          <p className="m-0 text-[0.6875rem] text-slate-500">Use Style, Align to move the button.</p>
        </FieldGroup>
      )

    case 'quote':
      return (
        <FieldGroup title="Quote">
          <Field label="Words">
            <TextArea value={content.body} rows={4} maxLength={PUBLIC_PAGE_TEXT_BODY_MAX} onChange={(body) => setContent({ body }, 'body')} />
          </Field>
          <Field label="Who said it">
            <TextInput value={content.cite} maxLength={PUBLIC_PAGE_TEXT_HEADING_MAX} placeholder="Name, role" onChange={(cite) => setContent({ cite }, 'cite')} />
          </Field>
          <p className="m-0 text-[0.6875rem] text-slate-500">Ask people before quoting them by name.</p>
        </FieldGroup>
      )

    case 'spacer':
      return (
        <FieldGroup title="Height">
          <Slider label="Height" value={content.size ?? 48} min={0} max={400} onChange={(size) => setContent({ size: size ?? 48 }, 'size')} />
        </FieldGroup>
      )

    case 'image':
      return (
        <FieldGroup title="Image">
          <ImageField value={content.image} accessToken={accessToken} onChange={(image) => setContent({ image })} />
          <Field label="Caption">
            <TextInput value={content.caption} maxLength={PUBLIC_PAGE_IMAGE_CAPTION_MAX} onChange={(caption) => setContent({ caption }, 'caption')} />
          </Field>
          <Field label="Description for screen readers" hint="What the image shows. Leave empty to use the caption.">
            <TextInput value={content.alt} maxLength={PUBLIC_PAGE_IMAGE_ALT_MAX} onChange={(alt) => setContent({ alt }, 'alt')} />
          </Field>
          <p className="m-0 text-[0.6875rem] leading-snug text-slate-500">
            JPG, PNG, WebP or GIF, up to 10 MB. Only use images you have the right to share.
          </p>
        </FieldGroup>
      )

    case 'video': {
      const ok = videoEmbedUrl(content.url)
      return (
        <FieldGroup title="Video">
          <Field
            label="YouTube or Vimeo link"
            hint={content.url?.trim() && !ok ? 'This does not look like a YouTube or Vimeo video link.' : 'Copy the link from the address bar or the Share button.'}
          >
            <TextInput type="url" value={content.url} maxLength={PUBLIC_PAGE_URL_MAX} placeholder="https://www.youtube.com/watch?v=..." onChange={(url) => setContent({ url }, 'url')} />
          </Field>
          <Field label="Caption">
            <TextInput value={content.caption} maxLength={PUBLIC_PAGE_IMAGE_CAPTION_MAX} onChange={(caption) => setContent({ caption }, 'caption')} />
          </Field>
          <p className="m-0 text-[0.6875rem] text-slate-500">
            YouTube videos play from youtube-nocookie.com, so no tracking cookie is set until a
            visitor presses play.
          </p>
        </FieldGroup>
      )
    }

    case 'gallery':
      return (
        <FieldGroup title="Photos">
          <Field label="Heading (optional)">
            <TextInput value={content.heading} maxLength={PUBLIC_PAGE_TEXT_HEADING_MAX} onChange={(heading) => setContent({ heading }, 'heading')} />
          </Field>
          <ItemsEditor
            items={content.items ?? []}
            onChange={(items) => setContent({ items })}
            newItem={() => ({ key: newItemKey() })}
            addLabel="Add a photo"
            render={(item, update) => (
              <>
                <ImageField compact value={item.image} accessToken={accessToken} onChange={(image) => update({ image })} />
                <TextInput value={item.title} placeholder="Caption" maxLength={PUBLIC_PAGE_IMAGE_CAPTION_MAX} onChange={(title) => update({ title })} />
              </>
            )}
          />
        </FieldGroup>
      )

    case 'imageText':
      return (
        <>
          <FieldGroup title="Image">
            <ImageField value={content.image} accessToken={accessToken} onChange={(image) => setContent({ image })} />
            <Field label="Description for screen readers">
              <TextInput value={content.alt} maxLength={PUBLIC_PAGE_IMAGE_ALT_MAX} onChange={(alt) => setContent({ alt }, 'alt')} />
            </Field>
          </FieldGroup>
          <FieldGroup title="Words">
            <Field label="Heading">
              <TextInput value={content.heading} maxLength={PUBLIC_PAGE_TEXT_HEADING_MAX} onChange={(heading) => setContent({ heading }, 'heading')} />
            </Field>
            <Field label="Text">
              <RichTextArea value={content.body} maxLength={PUBLIC_PAGE_TEXT_BODY_MAX} onChange={(body) => setContent({ body }, 'body')} />
            </Field>
          </FieldGroup>
          <FieldGroup title="Button (optional)">
            <Field label="Label">
              <TextInput value={content.label} maxLength={PUBLIC_PAGE_LABEL_MAX} onChange={(label) => setContent({ label }, 'label')} />
            </Field>
            <Field label="Link" hint={linkHint(content.url)}>
              <TextInput type="url" value={content.url} maxLength={PUBLIC_PAGE_URL_MAX} placeholder="https://" onChange={(url) => setContent({ url }, 'url')} />
            </Field>
          </FieldGroup>
        </>
      )

    case 'stat':
      return (
        <FieldGroup title="Figure">
          <Field label="Which number" hint="Read from your project records, so it is always up to date.">
            <Select
              value={content.metric ?? 'trees'}
              onChange={(metric) => setContent({ metric })}
              options={PUBLIC_PAGE_STAT_METRICS.map((metric) => ({ id: metric, label: STAT_METRIC_LABELS[metric] }))}
            />
          </Field>
          <Field label="Label (optional)" hint="Leave empty to use the theme's own wording.">
            <TextInput value={content.label} maxLength={PUBLIC_PAGE_LABEL_MAX} onChange={(label) => setContent({ label }, 'label')} />
          </Field>
          <Field label="Second line (optional)">
            <TextInput value={content.hint} maxLength={PUBLIC_PAGE_SHORT_MAX} onChange={(hint) => setContent({ hint }, 'hint')} />
          </Field>
        </FieldGroup>
      )

    case 'customStat':
      return (
        <FieldGroup title="Figure">
          <Field label="Number" hint="Typed as shown, for example 12,000 or 85%.">
            <TextInput value={content.value} maxLength={24} onChange={(value) => setContent({ value }, 'value')} />
          </Field>
          <Field label="Label">
            <TextInput value={content.label} maxLength={PUBLIC_PAGE_LABEL_MAX} onChange={(label) => setContent({ label }, 'label')} />
          </Field>
          <Field label="Second line (optional)">
            <TextInput value={content.hint} maxLength={PUBLIC_PAGE_SHORT_MAX} onChange={(hint) => setContent({ hint }, 'hint')} />
          </Field>
          <p className="m-0 text-[0.6875rem] text-slate-500">
            This number is not checked against your records. Only publish what you can back up.
          </p>
        </FieldGroup>
      )

    case 'faq':
      return (
        <FieldGroup title="Questions">
          <Field label="Heading (optional)">
            <TextInput value={content.heading} maxLength={PUBLIC_PAGE_TEXT_HEADING_MAX} onChange={(heading) => setContent({ heading }, 'heading')} />
          </Field>
          <ItemsEditor
            items={content.items ?? []}
            onChange={(items) => setContent({ items })}
            newItem={() => ({ key: newItemKey(), title: '', body: '' })}
            addLabel="Add a question"
            render={(item, update) => (
              <>
                <TextInput value={item.title} placeholder="Question" maxLength={PUBLIC_PAGE_TEXT_HEADING_MAX} onChange={(title) => update({ title })} />
                <TextArea value={item.body} placeholder="Answer. Links and **bold** work here." rows={3} maxLength={PUBLIC_PAGE_TEXT_BODY_MAX} onChange={(body) => update({ body })} />
              </>
            )}
          />
        </FieldGroup>
      )

    case 'logos':
      return (
        <FieldGroup title="Logos">
          <Field label="Heading (optional)">
            <TextInput value={content.heading} maxLength={PUBLIC_PAGE_TEXT_HEADING_MAX} onChange={(heading) => setContent({ heading }, 'heading')} />
          </Field>
          <ItemsEditor
            items={content.items ?? []}
            onChange={(items) => setContent({ items })}
            newItem={() => ({ key: newItemKey() })}
            addLabel="Add a logo"
            render={(item, update) => (
              <>
                <ImageField compact value={item.image} accessToken={accessToken} onChange={(image) => update({ image })} />
                <TextInput value={item.title} placeholder="Partner name" maxLength={PUBLIC_PAGE_TEXT_HEADING_MAX} onChange={(title) => update({ title })} />
                <TextInput type="url" value={item.url} placeholder="https:// (optional)" maxLength={PUBLIC_PAGE_URL_MAX} onChange={(url) => update({ url })} />
              </>
            )}
          />
          <p className="m-0 text-[0.6875rem] text-slate-500">
            PNG with a clear background looks best. Check partners agree to being shown.
          </p>
        </FieldGroup>
      )

    case 'contact':
      return (
        <>
          <FieldGroup title="Words">
            <Field label="Heading">
              <TextInput value={content.heading} maxLength={PUBLIC_PAGE_TEXT_HEADING_MAX} onChange={(heading) => setContent({ heading }, 'heading')} />
            </Field>
            <Field label="Text">
              <RichTextArea value={content.body} rows={4} maxLength={PUBLIC_PAGE_TEXT_BODY_MAX} onChange={(body) => setContent({ body }, 'body')} />
            </Field>
          </FieldGroup>
          <FieldGroup title="Ways to reach you">
            <Field label="Email">
              <TextInput type="email" value={content.email} placeholder="team@example.org" onChange={(email) => setContent({ email }, 'email')} />
            </Field>
            <Field label="Phone">
              <TextInput type="tel" value={content.phone} maxLength={40} onChange={(phone) => setContent({ phone }, 'phone')} />
            </Field>
            <Field label="Button label">
              <TextInput value={content.label} maxLength={PUBLIC_PAGE_LABEL_MAX} placeholder="Donate" onChange={(label) => setContent({ label }, 'label')} />
            </Field>
            <Field label="Button link" hint={linkHint(content.url)}>
              <TextInput type="url" value={content.url} maxLength={PUBLIC_PAGE_URL_MAX} placeholder="https://" onChange={(url) => setContent({ url }, 'url')} />
            </Field>
            <p className="m-0 text-[0.6875rem] text-slate-500">
              Use a shared team address, not a personal one. Anyone can read this page.
            </p>
          </FieldGroup>
        </>
      )

    case 'photos':
      return (
        <PhotosBlockEditor
          content={content}
          accessToken={accessToken}
          projectUid={projectUid}
          onChange={(next) => onChange({ content: next })}
          onPhotosKnown={onPhotosKnown}
          onClose={onClose}
        />
      )

    default:
      return (
        <FieldGroup title="Content">
          <p className="m-0 text-[0.75rem] leading-snug text-slate-600">
            This block is built from your project records, so there is nothing to type here. Change
            its look above, or its colours and spacing under Style.
          </p>
        </FieldGroup>
      )
  }
}

function StyleFields({
  style,
  setStyle,
  reset,
  swatches,
  accessToken,
}: {
  style: PublicPageBlockStyle
  setStyle: (changes: Partial<PublicPageBlockStyle>, field?: string) => void
  reset: () => void
  swatches: string[]
  accessToken: string
}) {
  const hasStyle = Boolean(sanitizeBlockStyle(style))

  return (
    <>
      <FieldGroup title="Colours">
        <ColorField label="Background" value={style.background} swatches={swatches} onChange={(background) => setStyle({ background }, 'background')} />
        <ColorField label="Text" value={style.text} swatches={swatches} onChange={(text) => setStyle({ text }, 'text')} />
        <ColorField label="Accent (links, buttons, figures)" value={style.accent} swatches={swatches} onChange={(accent) => setStyle({ accent }, 'accent')} />
        <p className="m-0 text-[0.6875rem] leading-snug text-slate-500">
          Check light text on a dark background (and the other way round) is easy to read.
        </p>
      </FieldGroup>

      <FieldGroup title="Background image">
        <ImageField value={style.backgroundImage} accessToken={accessToken} onChange={(backgroundImage) => setStyle({ backgroundImage })} />
        {style.backgroundImage ? (
          <Slider label="Darken" unit="%" value={style.overlay} min={0} max={STYLE_LIMITS.overlay} placeholder="0%" onChange={(overlay) => setStyle({ overlay }, 'overlay')} />
        ) : null}
      </FieldGroup>

      <FieldGroup title="Layout">
        <Field label="Content width">
          <Segmented
            value={style.width ?? 'normal'}
            onChange={(width) => setStyle({ width })}
            options={[
              { id: 'narrow', label: 'Narrow' },
              { id: 'normal', label: 'Normal' },
              { id: 'wide', label: 'Wide' },
              { id: 'full', label: 'Full' },
            ]}
          />
        </Field>
        <Field label="Background covers">
          <Segmented
            value={style.boxed ? 'box' : 'page'}
            onChange={(value) => setStyle({ boxed: value === 'box' ? true : undefined })}
            options={[
              { id: 'page', label: 'Full page width' },
              { id: 'box', label: 'Content only (card)' },
            ]}
          />
        </Field>
        <Field label="Align">
          <Segmented
            value={style.align ?? ''}
            onChange={(align) => setStyle({ align: align || undefined })}
            options={[
              { id: '', label: 'Theme' },
              { id: 'left', label: <AlignLeft size={14} />, title: 'Left' },
              { id: 'center', label: <AlignCenter size={14} />, title: 'Centre' },
              { id: 'right', label: <AlignRight size={14} />, title: 'Right' },
            ]}
          />
        </Field>
        <Slider label="Size" unit="%" value={style.scale} min={STYLE_LIMITS.scaleMin} max={STYLE_LIMITS.scaleMax} step={5} placeholder="100%" fallback={100} onChange={(scale) => setStyle({ scale }, 'scale')} />
      </FieldGroup>

      <FieldGroup title="Spacing">
        <Slider label="Padding top" value={style.paddingTop} min={0} max={STYLE_LIMITS.padding} onChange={(paddingTop) => setStyle({ paddingTop }, 'paddingTop')} />
        <Slider label="Padding bottom" value={style.paddingBottom} min={0} max={STYLE_LIMITS.padding} onChange={(paddingBottom) => setStyle({ paddingBottom }, 'paddingBottom')} />
        <Slider label="Padding sides" value={style.paddingX} min={0} max={STYLE_LIMITS.padding} onChange={(paddingX) => setStyle({ paddingX }, 'paddingX')} />
        <Slider label="Extra space above" value={style.marginTop} min={0} max={STYLE_LIMITS.margin} placeholder="0px" onChange={(marginTop) => setStyle({ marginTop }, 'marginTop')} />
        <Slider label="Extra space below" value={style.marginBottom} min={0} max={STYLE_LIMITS.margin} placeholder="0px" onChange={(marginBottom) => setStyle({ marginBottom }, 'marginBottom')} />
      </FieldGroup>

      <FieldGroup title="Border and shadow">
        <Slider label="Border" value={style.borderWidth} min={0} max={STYLE_LIMITS.border} placeholder="None" onChange={(borderWidth) => setStyle({ borderWidth }, 'borderWidth')} />
        {style.borderWidth ? (
          <ColorField label="Border colour" value={style.borderColor} swatches={swatches} onChange={(borderColor) => setStyle({ borderColor }, 'borderColor')} />
        ) : null}
        <Slider label="Corner radius" value={style.radius} min={0} max={STYLE_LIMITS.radius} placeholder="Square" onChange={(radius) => setStyle({ radius }, 'radius')} />
        <Field label="Shadow">
          <Segmented
            value={style.shadow ?? 'none'}
            onChange={(shadow) => setStyle({ shadow })}
            options={[
              { id: 'none', label: 'None' },
              { id: 'sm', label: 'Soft' },
              { id: 'md', label: 'Medium' },
              { id: 'lg', label: 'Strong' },
            ]}
          />
        </Field>
      </FieldGroup>

      <FieldGroup title="Visibility and links">
        <Field label="Show on">
          <Segmented
            value={style.hideOn ?? 'all'}
            onChange={(value) => setStyle({ hideOn: value === 'all' ? undefined : value })}
            options={[
              { id: 'all', label: 'All screens' },
              { id: 'desktop', label: <><Smartphone size={13} /> Phones only</>, title: 'Hidden on larger screens' },
              { id: 'mobile', label: <><Monitor size={13} /> Desktop only</>, title: 'Hidden on phones' },
            ]}
          />
        </Field>
        <Field
          label="Anchor name"
          hint={style.anchor ? `Link to this block with #${style.anchor}` : 'Lower case letters, numbers and dashes. Lets a button jump here.'}
        >
          <TextInput
            value={style.anchor}
            maxLength={40}
            placeholder="donate"
            onChange={(anchor) =>
              setStyle({ anchor: anchor.toLowerCase().replace(/[^a-z0-9-]/g, '-') || undefined }, 'anchor')
            }
          />
        </Field>
      </FieldGroup>

      <div className="px-4 py-4">
        <button
          type="button"
          disabled={!hasStyle}
          onClick={reset}
          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[6px] border border-slate-300 text-[0.75rem] font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <RotateCcw size={13} />
          Reset style to the theme
        </button>
      </div>
    </>
  )
}

function IconButton({
  label,
  onClick,
  children,
  danger,
}: {
  label: string
  onClick: () => void
  children: ReactNode
  danger?: boolean
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`flex h-7 w-7 items-center justify-center rounded-[6px] text-slate-600 hover:bg-slate-100 ${danger ? 'hover:bg-red-50 hover:text-red-700' : ''}`}
    >
      {children}
    </button>
  )
}
