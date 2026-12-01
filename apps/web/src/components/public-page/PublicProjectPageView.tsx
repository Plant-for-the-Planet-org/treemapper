import { Fragment } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { BLOCKS } from './blocks'
import { resolveCopy } from './copy'
import { ratioParts } from './layout'
import { MadeWithTreeMapper, PP_CONTAINER } from './primitives'
import { styleToCss } from './style'
import './public-page.css'
import type { BlockSpec, ThemeConfig } from './themes'
import type { PublicProjectPage } from './types'

/**
 * Renders a public project page in a given theme.
 *
 * All the renderer does is walk a block list. It knows nothing about what any
 * block contains, which is the point: a theme is data, and the blocks are
 * shared by all four of them.
 *
 * Three jobs beyond that walk:
 *  1. Put the theme's tokens on the wrapper as CSS custom properties, so every
 *     block styles itself from variables rather than from props.
 *  2. Group consecutive blocks that declare the same `surface` into one band,
 *     which is how the Full theme draws its story half and its detail half on
 *     different grounds without any block knowing where it sits.
 *  3. Hand each rendered block to `wrapBlock` (and each column to
 *     `wrapColumn`) when given, which are the only seams the layout editor
 *     needs. The editor adds its handles around
 *     the real block rather than drawing a stand-in, so what someone arranges
 *     is literally the page a visitor gets.
 */
export function PublicProjectPageView({
  data,
  theme,
  fontClassName,
  blocks,
  wrapBlock,
  wrapColumn,
  credit = true,
}: {
  data: PublicProjectPage
  theme: ThemeConfig
  /** `next/font` variable classes for the faces this theme uses. */
  fontClassName: string
  /** The arrangement to render. Defaults to the theme's own list. */
  blocks?: BlockSpec[]
  /** Editor hook. Left out on every public render. */
  wrapBlock?: (spec: BlockSpec, node: ReactNode) => ReactNode
  /** Editor hook for one column of a columns block, so it can take drops. */
  wrapColumn?: (section: BlockSpec, column: number, children: ReactNode) => ReactNode
  /**
   * The "Made with TreeMapper" strip under the last block. On by default and
   * outside the block list, so no saved layout can drop it. Only the embed
   * turns it off, because it carries the same badge in its own footer.
   */
  credit?: boolean
}) {
  const copy = resolveCopy(theme.tone, data)
  const list = blocks ?? theme.blocks
  const bands = groupBySurface(list)
  const editing = Boolean(wrapBlock)

  const renderBlock = (spec: BlockSpec, index: number): ReactNode => {
    const key = spec.key ?? `${spec.id}-${index}`
    let node: ReactNode

    if (spec.id === 'columns') {
      node = (
        <ColumnsLayout spec={spec}>
          {(spec.columns ?? []).map((column, columnIndex) => {
            const children = column.map((child, childIndex) => renderBlock(child, childIndex))
            return (
              <Fragment key={columnIndex}>
                {wrapColumn ? (
                  wrapColumn(spec, columnIndex, children)
                ) : (
                  <div className="pp-col">{children}</div>
                )}
              </Fragment>
            )
          })}
        </ColumnsLayout>
      )
    } else {
      const Block = BLOCKS[spec.id]
      if (!Block) return null
      node = <Block data={data} theme={theme} copy={copy} spec={spec} />
    }

    const styled = <StyledBlock spec={spec} editing={editing}>{node}</StyledBlock>
    return <Fragment key={key}>{wrapBlock ? wrapBlock(spec, styled) : styled}</Fragment>
  }

  return (
    <div
      className={`pp-root ${fontClassName}`}
      style={theme.tokens as CSSProperties}
      data-pp-theme={theme.id}
    >
      {bands.map((band, bandIndex) => (
        <Band key={`${band.surface}-${bandIndex}`} surface={band.surface}>
          {band.blocks.map((spec, index) => renderBlock(spec, index))}
        </Band>
      ))}
      {credit ? (
        <div className="flex justify-center px-4 py-5" style={{ background: 'var(--pp-bg)' }}>
          <MadeWithTreeMapper source="public_page" />
        </div>
      ) : null}
    </div>
  )
}

/**
 * Applies a block's own style through a wrapper. A block with no style gets
 * no wrapper at all, so a page nobody styled renders exactly as before.
 */
function StyledBlock({
  spec,
  editing,
  children,
}: {
  spec: BlockSpec
  editing: boolean
  children: ReactNode
}) {
  const css = styleToCss(spec.style, editing)
  if (!css) return <>{children}</>
  const anchor = spec.style?.anchor
  return (
    <div id={anchor} className={`${css.className} scroll-mt-20`} style={css.outer}>
      {css.box ? <div style={css.box}>{children}</div> : children}
    </div>
  )
}

/**
 * A row of columns. The grid stacks to one column when its own width is
 * narrow (a container query, not a viewport one), so it also stacks inside a
 * narrow editor preview and not only on a phone.
 */
function ColumnsLayout({ spec, children }: { spec: BlockSpec; children: ReactNode }) {
  const parts = ratioParts(spec.content?.ratio)
  const gap = spec.content?.gap ?? 32
  const align = spec.content?.valign ?? 'start'
  return (
    <section className="pp-section">
      <div className={PP_CONTAINER}>
        <div className="pp-cols-wrap">
          <div
            className="pp-cols"
            style={{
              gridTemplateColumns: parts.map((part) => `minmax(0, ${part}fr)`).join(' '),
              gap: `${gap}px`,
              alignItems: align,
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </section>
  )
}

interface Band {
  surface: 'base' | 'detail'
  blocks: BlockSpec[]
}

function groupBySurface(blocks: BlockSpec[]): Band[] {
  const bands: Band[] = []
  for (const spec of blocks) {
    const surface = spec.surface ?? 'base'
    const last = bands[bands.length - 1]
    if (last && last.surface === surface) last.blocks.push(spec)
    else bands.push({ surface, blocks: [spec] })
  }
  return bands
}

/**
 * One background region. Vertical rhythm lives here rather than on each block,
 * so a block can be moved between themes without carrying its own spacing
 * assumptions with it.
 */
function Band({ surface, children }: { surface: 'base' | 'detail'; children: ReactNode }) {
  if (surface === 'detail') {
    return (
      <div
        style={{
          background: 'var(--pp-detail-bg, var(--pp-bg))',
          borderTop: '1px solid var(--pp-line)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--pp-gap)',
          paddingTop: 'var(--pp-gap)',
          paddingBottom: 'var(--pp-gap)',
        }}
      >
        {children}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--pp-gap)' }}>{children}</div>
  )
}
