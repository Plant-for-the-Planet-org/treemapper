import { fmtCount, fmtNum, humanizeStatus, isThreatened } from '../format'
import { EmptyNote, PhotoTile, Pill, Section, SectionHeading, TableScroll } from '../primitives'
import type { PublicPageSpecies } from '../types'
import type { BlockProps } from './types'

/** Warm amber, readable as dark text on its own tint. Not red, which reads as an error. */
const THREAT_COLOR = { bg: '#fbeadb', fg: '#7a3c10' }
const POLLINATOR_COLOR = { bg: '#f6e9f1', fg: '#6d2a52' }

/**
 * What is growing here.
 *
 * The biodiversity flags are the part worth having: native, threatened and
 * pollinator-friendly come straight from `scientific_species` and almost no
 * other public tree page can show them. Both variants render the same flags,
 * so the cards are not a softer claim than the table.
 */
export function SpeciesBlock({ data, theme, copy, spec }: BlockProps) {
  if (!data.species.length) {
    return (
      <Section id="pp-species">
        <SectionHeading tone={theme.tone} title={copy.speciesHeading} />
        <EmptyNote>No species have been recorded against this project yet.</EmptyNote>
      </Section>
    )
  }

  const variant = spec.variant ?? 'table'
  // No species carries sourced biodiversity data, so the page says nothing
  // about native status or conservation rather than rendering a column
  // default as a finding. See `speciesAssessed` on the server.
  const assessed = data.totals.speciesAssessed > 0
  const summary = copy.speciesSummary ?? undefined

  return (
    <Section id="pp-species">
      <SectionHeading
        tone={theme.tone}
        title={copy.speciesHeading}
        meta={theme.tone !== 'simple' ? summary : undefined}
        lead={theme.tone === 'simple' ? summary : undefined}
      />
      {variant === 'cards' ? (
        <Cards data={data} simple={theme.tone === 'simple'} assessed={assessed} />
      ) : (
        <Table data={data} assessed={assessed} />
      )}
    </Section>
  )
}

/** The server sends trees without a known species as one row with no name. */
const isNamed = (species: PublicPageSpecies) => Boolean(species.scientificName || species.commonName)

function Flags({ species, simple }: { species: PublicPageSpecies; simple?: boolean }) {
  const threatened = isThreatened(species.conservationStatus, species.isEndangered)
  return (
    <div className="flex flex-wrap gap-1.5">
      {species.isNative ? (
        <Pill tone={simple ? 'solid' : 'soft'}>{simple ? 'Grows here naturally' : 'Native'}</Pill>
      ) : null}
      {threatened ? (
        <Pill tone={simple ? 'solid' : 'soft'} color={simple ? { bg: '#8a3c10', fg: '#ffffff' } : THREAT_COLOR}>
          {simple ? 'At risk' : (humanizeStatus(species.conservationStatus) ?? 'Threatened')}
        </Pill>
      ) : null}
      {species.pollinatorFriendly ? (
        <Pill tone={simple ? 'solid' : 'soft'} color={simple ? { bg: '#a63d62', fg: '#ffffff' } : POLLINATOR_COLOR}>
          {simple ? 'Good for bees' : 'Pollinators'}
        </Pill>
      ) : null}
    </div>
  )
}

function Table({ data, assessed }: { data: BlockProps['data']; assessed: boolean }) {
  const named = data.species.filter(isNamed)
  const unnamed = data.species.filter((row) => !isNamed(row))
  const shown = [...named.slice(0, 8), ...unnamed]
  // The payload lists the largest species only, so the rest is counted from the
  // totals, and its trees are printed only when every species is in the list.
  const restCount = data.totals.species - Math.min(named.length, 8)
  const restTrees = named.slice(8).reduce((sum, row) => sum + row.trees, 0)
  const complete = named.length >= data.totals.species

  return (
    <TableScroll>
      <table className="pp-table">
        <thead>
          <tr>
            <th style={{ width: '30%' }}>Scientific name</th>
            <th style={{ width: '26%' }}>Common name</th>
            <th style={{ textAlign: 'right' }}>Trees</th>
            {assessed ? <th>Native</th> : null}
            {assessed ? <th>Conservation status</th> : null}
          </tr>
        </thead>
        <tbody>
          {shown.map((species, index) => (
            <tr key={species.uid ?? `${species.scientificName}-${index}`}>
              <td className={species.scientificName ? 'italic' : undefined}>
                {species.scientificName ?? 'Not identified yet'}
              </td>
              <td>{species.commonName ?? '-'}</td>
              <td className="pp-num" style={{ textAlign: 'right' }}>
                {fmtNum(species.trees)}
              </td>
              {assessed ? (
                <td>{species.isNative === null ? 'Not assessed' : species.isNative ? 'Yes' : 'No'}</td>
              ) : null}
              {assessed ? (
                <td>
                  {isThreatened(species.conservationStatus, species.isEndangered) ? (
                    <Pill color={THREAT_COLOR}>
                      {humanizeStatus(species.conservationStatus) ?? 'Threatened'}
                    </Pill>
                  ) : (
                    <span style={{ color: 'var(--pp-muted)' }}>
                      {humanizeStatus(species.conservationStatus) ?? 'Not assessed'}
                    </span>
                  )}
                </td>
              ) : null}
            </tr>
          ))}
          {restCount > 0 ? (
            <tr>
              <td colSpan={assessed ? 5 : 3} className="text-[0.8125rem]" style={{ color: 'var(--pp-muted)' }}>
                {fmtNum(restCount)} more species
                {complete ? `, ${fmtCount(restTrees, 'tree', 'trees')}` : ''}.
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </TableScroll>
  )
}

function Cards({ data, simple, assessed }: { data: BlockProps['data']; simple: boolean; assessed: boolean }) {
  const shown = data.species.filter(isNamed).slice(0, 5)
  // Few species have a picture. A row of empty frames says nothing, so the
  // frames come only when at least one of them is filled.
  const pictures = shown.some((species) => species.image)

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
      {shown.map((species, index) => (
        <div
          key={species.uid ?? `${species.scientificName}-${index}`}
          className="pt-4"
          style={{ borderTop: '2px solid var(--pp-accent)' }}
        >
          {pictures ? (
            <div className="mb-3.5">
              <PhotoTile image={species.image} folder="species" height={120} />
            </div>
          ) : null}
          <div className="text-base font-semibold">
            {species.commonName ?? species.scientificName ?? 'Unidentified'}
          </div>
          {species.scientificName ? (
            <div className="mt-0.5 text-[0.8125rem] italic" style={{ color: 'var(--pp-muted)' }}>
              {species.scientificName}
            </div>
          ) : null}
          {assessed ? (
            <div className="mt-2.5">
              <Flags species={species} simple={simple} />
            </div>
          ) : null}
          <div className="mt-2.5 text-[0.8125rem]" style={{ color: 'var(--pp-muted)' }}>
            {fmtCount(species.trees, 'tree', 'trees')}
          </div>
        </div>
      ))}
    </div>
  )
}
