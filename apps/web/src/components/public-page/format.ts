/**
 * Formatters shared by every block, so a number reads the same whichever theme
 * is rendering it.
 */

export function fmtNum(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '0'
  return value.toLocaleString('en-US')
}

/** Tree counts can be fractional in places. Show decimals only when there are any. */
export function fmtTrees(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '0'
  return value.toLocaleString('en-US', { maximumFractionDigits: 1 })
}

export function fmtHectares(value: number | null | undefined): string {
  if (!value) return '0'
  return value.toLocaleString('en-US', { maximumFractionDigits: 1 })
}

/** "1 site", "3 sites". Takes an already formatted figure when the number is not plain. */
export function fmtCount(value: number, one: string, many: string, shown = fmtNum(value)): string {
  return `${shown} ${value === 1 ? one : many}`
}

/**
 * Cuts a long text at the end of a sentence, or else of a word, so a page
 * opening stays an opening. Project descriptions run to thousands of characters.
 */
export function shorten(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max)
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
  if (sentence > max * 0.5) return cut.slice(0, sentence + 1)
  const word = cut.lastIndexOf(' ')
  return `${cut.slice(0, word > 0 ? word : max).replace(/[\s,;:.-]+$/, '')}...`
}

/** Returns a whole-number percentage, or null when there is nothing to divide by. */
export function pct(part: number, whole: number): number | null {
  if (!whole) return null
  return Math.round((part / whole) * 100)
}

export function fmtPercent(part: number, whole: number, fallback = 'n/a'): string {
  const value = pct(part, whole)
  return value === null ? fallback : `${value}%`
}

/** One decimal, used for survival where the difference between 89% and 89.4% matters. */
export function fmtRate(part: number, whole: number, fallback = 'n/a'): string {
  if (!whole) return fallback
  return `${((part / whole) * 100).toFixed(1)}%`
}

export function fmtDate(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function fmtShortDate(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function fmtMonthYear(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

export function yearOf(iso: string | null | undefined): number | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date.getFullYear()
}

/**
 * Turns an intervention type enum (`assisted-natural-regeneration`) into
 * something a stranger can read. Deliberately mechanical: new types appear in
 * the schema regularly and must not need a lookup table kept in step.
 */
export function humanizeType(type: string): string {
  const cleaned = type.replace(/[-_]+/g, ' ').trim()
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
}

/** The ecosystem in words, or null. "Unknown" is a stored value, not an ecosystem. */
export function ecosystemName(ecosystem: string | null | undefined): string | null {
  const value = ecosystem?.trim()
  if (!value || value.toLowerCase() === 'unknown') return null
  return humanizeType(value)
}

/** IUCN category codes come through in a few shapes. Render whatever arrives. */
export function humanizeStatus(status: string | null): string | null {
  if (!status) return null
  return humanizeType(status)
}

/** Older projects hold three-letter codes, which the runtime cannot name. Only the ones in use. */
const THREE_LETTER: Record<string, string> = { AUS: 'AU', GBR: 'GB', IND: 'IN', MEX: 'MX', PAK: 'PK' }

/**
 * "Mexico", not "MX ". The database stores ISO codes, sometimes with stray
 * whitespace, and a public page should name the country. Falls back to
 * whatever arrived when the code is not a region the runtime knows.
 */
export function countryName(code: string | null | undefined): string | null {
  const given = code?.trim().toUpperCase()
  if (!given) return null
  const trimmed = THREE_LETTER[given] ?? given
  if (!/^[A-Z]{2}$/.test(trimmed)) return code?.trim() || null
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(trimmed) ?? trimmed
  } catch {
    return trimmed
  }
}

const THREATENED = new Set(['vulnerable', 'endangered', 'critically endangered', 'critically_endangered'])

export function isThreatened(status: string | null, isEndangered: boolean | null): boolean {
  if (isEndangered) return true
  if (!status) return false
  return THREATENED.has(status.toLowerCase().replace(/_/g, ' '))
}
