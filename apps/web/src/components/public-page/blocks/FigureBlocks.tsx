import type { ResolvedCopy } from '../copy'
import { fmtHectares, fmtNum, fmtRate, fmtTrees } from '../format'
import { Section, Stat } from '../primitives'
import type { StatVariant } from '../primitives'
import type { PublicPageStatMetric, PublicProjectPage } from '../types'
import type { BlockProps } from './types'

/**
 * One figure on its own: either a project number read from the payload, or a
 * number the project typed.
 *
 * The project figure is never typed. It is read from the same totals the
 * headline numbers use, so a single figure can never disagree with the rest of
 * the page. Only its label may be reworded.
 */

export const STAT_METRIC_LABELS: Record<PublicPageStatMetric, string> = {
  trees: 'Trees recorded',
  hectares: 'Hectares under work',
  sites: 'Sites',
  species: 'Species',
  contributors: 'Contributors',
  interventions: 'Field records',
  monitoringPlots: 'Monitoring plots',
  survival: 'Survival rate',
}

function metricValue(
  metric: PublicPageStatMetric,
  data: PublicProjectPage,
  copy: ResolvedCopy,
): { value: string; label: string } {
  const { totals, monitoring } = data
  switch (metric) {
    case 'trees':
      return { value: fmtTrees(totals.trees), label: copy.statLabels.trees }
    case 'hectares':
      return { value: fmtHectares(totals.hectares), label: copy.statLabels.hectares }
    case 'sites':
      return { value: fmtNum(totals.sites), label: copy.statLabels.sites }
    case 'species':
      return { value: fmtNum(totals.species), label: copy.statLabels.species }
    case 'contributors':
      return { value: fmtNum(totals.contributors), label: copy.statLabels.contributors }
    case 'interventions':
      return { value: fmtNum(totals.interventions), label: STAT_METRIC_LABELS.interventions }
    case 'monitoringPlots':
      return { value: fmtNum(totals.monitoringPlots), label: copy.statLabels.plots }
    case 'survival':
      return {
        value: fmtRate(monitoring.alive, monitoring.remeasured),
        label: 'of remeasured trees are alive',
      }
  }
}

function toStatVariant(variant: string | undefined): StatVariant {
  if (variant === 'display') return 'display'
  if (variant === 'rules') return 'rules'
  return 'cards'
}

export function StatBlock({ data, copy, spec }: BlockProps) {
  const metric = spec.content?.metric ?? 'trees'
  const figure = metricValue(metric, data, copy)
  return (
    <Section>
      <div className="pp-measure max-w-[420px]">
        <Stat
          value={figure.value}
          label={spec.content?.label?.trim() || figure.label}
          hint={spec.content?.hint?.trim() || undefined}
          variant={toStatVariant(spec.variant)}
        />
      </div>
    </Section>
  )
}

export function CustomStatBlock({ spec }: BlockProps) {
  const value = spec.content?.value?.trim()
  if (!value) return null
  return (
    <Section>
      <div className="pp-measure max-w-[420px]">
        <Stat
          value={value}
          label={spec.content?.label?.trim() ?? ''}
          hint={spec.content?.hint?.trim() || undefined}
          variant={toStatVariant(spec.variant)}
        />
      </div>
    </Section>
  )
}
