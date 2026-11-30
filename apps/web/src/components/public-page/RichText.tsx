import type { ReactNode } from 'react'
import { isExternalHref, safeHref } from './types'

/**
 * Typed text with a tiny bit of formatting, turned into React nodes.
 *
 * The whole model: a blank line starts a paragraph, lines starting with "- "
 * or "1. " are a list, and inline there is **bold**, *italic* and
 * [a link](https://...). Nothing here produces HTML from a string, so there is
 * no markup to inject. A link whose address fails `safeHref` renders as its
 * plain text.
 */
export function RichText({ value, className }: { value: string; className?: string }) {
  const blocks = value
    .trim()
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)

  return (
    <div className={`pp-rich ${className ?? ''}`}>
      {blocks.map((block, index) => {
        const lines = block.split('\n')
        const bullet = lines.every((line) => /^\s*[-*]\s+/.test(line))
        const numbered = lines.every((line) => /^\s*\d+[.)]\s+/.test(line))
        const spacing = index === 0 ? 'mt-0' : 'mt-4'

        if (bullet || numbered) {
          const items = lines.map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s+/, ''))
          const List = numbered ? 'ol' : 'ul'
          return (
            <List key={index} className={spacing}>
              {items.map((item, itemIndex) => (
                <li key={itemIndex}>{inline(item)}</li>
              ))}
            </List>
          )
        }

        return (
          <p key={index} className={`mb-0 whitespace-pre-line ${spacing}`}>
            {inline(block)}
          </p>
        )
      })}
    </div>
  )
}

const TOKEN = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\([^)\s]+\))/g

function inline(text: string): ReactNode[] {
  return text.split(TOKEN).map((part, index) => {
    if (!part) return null
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={index}>{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={index}>{part.slice(1, -1)}</em>
    }
    const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
    if (link) {
      const href = safeHref(link[2])
      if (!href) return <span key={index}>{link[1]}</span>
      const external = isExternalHref(href)
      return (
        <a
          key={index}
          href={href}
          {...(external ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})}
        >
          {link[1]}
        </a>
      )
    }
    return <span key={index}>{part}</span>
  })
}
