import { fmtCount, fmtDate, fmtNum, fmtRate, fmtShortDate } from '../format'
import { EmptyNote, Section, SectionHeading, TableScroll } from '../primitives'
import type { BlockProps } from './types'

/** A project can have hundreds of sites. The total row covers all of them. */
const SITES_SHOWN = 12

/**
 * Survival, per site.
 *
 * Shows losses rather than netting them out, and says in the footnote that the
 * rate covers remeasured trees only. A survival figure without that sentence
 * is the single easiest number on this page to misread.
 */
export function MonitoringBlock({ data, theme, copy }: BlockProps) {
  const { monitoring } = data

  if (!monitoring.remeasured) {
    return (
      <Section id="pp-monitoring">
        <SectionHeading tone={theme.tone} title={copy.monitoringHeading} />
        <EmptyNote>
          No trees have been remeasured yet, so there is no survival rate to publish.
        </EmptyNote>
      </Section>
    )
  }

  const sites = monitoring.perSite
    .filter((row) => row.trees > 0)
    .sort((a, b) => b.remeasured - a.remeasured || b.trees - a.trees)
  const rows = sites.slice(0, SITES_SHOWN)
  const moreSites = sites.length - rows.length

  // Trees recorded outside a site count in the total, so they need a row of
  // their own: without it the rows do not add up to the line below them.
  const total = data.verification.total
  const sum = (key: 'trees' | 'remeasured' | 'alive') => sites.reduce((all, row) => all + row[key], 0)
  const outside = {
    trees: total - sum('trees'),
    remeasured: monitoring.remeasured - sum('remeasured'),
    alive: monitoring.alive - sum('alive'),
  }
  const summary = fmtCount(monitoring.remeasured, 'tree', 'trees')

  return (
    <Section id="pp-monitoring">
      <SectionHeading
        tone={theme.tone}
        title={copy.monitoringHeading}
        meta={
          monitoring.lastCheckedAt
            ? `${summary} remeasured, most recently ${fmtDate(monitoring.lastCheckedAt)}`
            : `${summary} remeasured`
        }
      />

      <TableScroll>
        <table className="pp-table">
          <thead>
            <tr>
              <th style={{ width: '32%' }}>Site</th>
              <th style={{ textAlign: 'right' }}>Trees</th>
              <th>Last check</th>
              <th style={{ textAlign: 'right' }}>Remeasured</th>
              <th style={{ textAlign: 'right' }}>Alive</th>
              <th style={{ textAlign: 'right' }}>Survival</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.uid}>
                <td>{row.name}</td>
                <td className="pp-num" style={{ textAlign: 'right' }}>
                  {fmtNum(row.trees)}
                </td>
                <td className="pp-num">{fmtShortDate(row.lastCheckedAt) ?? 'Not yet'}</td>
                <td className="pp-num" style={{ textAlign: 'right' }}>
                  {fmtNum(row.remeasured)}
                </td>
                <td className="pp-num" style={{ textAlign: 'right' }}>
                  {fmtNum(row.alive)}
                </td>
                <td className="pp-num" style={{ textAlign: 'right' }}>
                  {fmtRate(row.alive, row.remeasured, '-')}
                </td>
              </tr>
            ))}
            {moreSites > 0 ? (
              <tr>
                <td colSpan={6} className="text-[0.8125rem]" style={{ color: 'var(--pp-muted)' }}>
                  {fmtCount(moreSites, 'more site', 'more sites')}, counted in the total.
                </td>
              </tr>
            ) : null}
            {outside.trees > 0 ? (
              <tr>
                <td>Outside these sites</td>
                <td className="pp-num" style={{ textAlign: 'right' }}>
                  {fmtNum(outside.trees)}
                </td>
                <td />
                <td className="pp-num" style={{ textAlign: 'right' }}>
                  {fmtNum(outside.remeasured)}
                </td>
                <td className="pp-num" style={{ textAlign: 'right' }}>
                  {fmtNum(outside.alive)}
                </td>
                <td className="pp-num" style={{ textAlign: 'right' }}>
                  {fmtRate(outside.alive, outside.remeasured, '-')}
                </td>
              </tr>
            ) : null}
            <tr data-total="">
              <td>{outside.trees > 0 ? 'All trees' : 'All sites'}</td>
              <td className="pp-num" style={{ textAlign: 'right' }}>
                {fmtNum(total)}
              </td>
              <td />
              <td className="pp-num" style={{ textAlign: 'right' }}>
                {fmtNum(monitoring.remeasured)}
              </td>
              <td className="pp-num" style={{ textAlign: 'right' }}>
                {fmtNum(monitoring.alive)}
              </td>
              <td className="pp-num" style={{ textAlign: 'right' }}>
                {fmtRate(monitoring.alive, monitoring.remeasured, '-')}
              </td>
            </tr>
          </tbody>
        </table>
      </TableScroll>

      <p className="mt-4 mb-0 max-w-[72ch] text-xs" style={{ color: 'var(--pp-muted)' }}>
        {copy.monitoringNote}
      </p>
    </Section>
  )
}
