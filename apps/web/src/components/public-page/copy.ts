import {
  countryName,
  ecosystemName,
  fmtCount,
  fmtHectares,
  fmtNum,
  fmtPercent,
  fmtTrees,
  pct,
  shorten,
  yearOf,
} from './format'
import type { Tone } from './themes'
import type { PublicProjectPage } from './types'

/**
 * Wording per tone.
 *
 * The same number reads very differently to a funder and to a school, so tone
 * lives here rather than being branched inside fifteen block components. A
 * block asks for a string and never knows which theme it is in.
 *
 * Simple English throughout, and no em dashes.
 */

export interface Copy {
  heroEyebrow: (d: PublicProjectPage) => string
  heroHeadline: (d: PublicProjectPage) => string
  heroSubline: (d: PublicProjectPage) => string
  statLabels: Record<
    'trees' | 'hectares' | 'sites' | 'species' | 'plots' | 'contributors',
    string
  >
  verificationHeadline: (d: PublicProjectPage) => string
  verificationLabels: { gps: string; photo: string; onSite: string }
  narrativeLead: string
  narrativeBody: (d: PublicProjectPage) => string
  monitoringHeading: string
  monitoringSummary: (d: PublicProjectPage) => string
  monitoringNote: string
  speciesHeading: string
  /** Null when no species carries sourced biodiversity data. */
  speciesSummary: (d: PublicProjectPage) => string | null
  workHeading: string
  workOtherHeading: string
  timelineHeading: string
  timelineNote: string
  mapHeading: string
  mapCaption: (d: PublicProjectPage) => string
  mapPrivacy: string
  photosHeading: string
  peopleHeading: (d: PublicProjectPage) => string
  peopleConsentNote: (d: PublicProjectPage) => string
  badgesHeading: string
  dataHeading: string
  dataBody: string
  shareHeading: string
  goalHeading: string
  goalNote: (d: PublicProjectPage) => string
  detailHeading: string
  detailBody: string
  footerLine: (d: PublicProjectPage) => string
}

/** "Tropical moist forests, Mexico". Also used by the share image. */
export const where = (d: PublicProjectPage) =>
  [ecosystemName(d.project.ecosystem), countryName(d.project.country)].filter(Boolean).join(', ')

/** The opening shows this much of the project's own description. */
const HERO_TEXT_MAX = 320

/**
 * The headline of the evidence band: the photo share, or the GPS share when no
 * tree has a photo. "0% have a photo" as the biggest line of the band reads as
 * a failure. The band still prints the 0% next to it, so nothing is hidden.
 */
const evidence = (d: PublicProjectPage, photo: string, gps: string) => {
  const { withPhoto, withLocation, total } = d.verification
  const noPhotos = !pct(withPhoto, total) && Boolean(pct(withLocation, total))
  return noPhotos ? `${fmtPercent(withLocation, total)} ${gps}` : `${fmtPercent(withPhoto, total)} ${photo}`
}

const sitesAndArea = (d: PublicProjectPage, one: string, many: string, join: string) => {
  const sites = fmtCount(d.totals.sites, one, many)
  if (!d.totals.hectares) return sites
  return `${sites}${join}${fmtCount(d.totals.hectares, 'hectare', 'hectares', fmtHectares(d.totals.hectares))}`
}

/** True when the project turned names on and someone's name may be shown. */
const showsNames = (d: PublicProjectPage) => d.people.members.some((person) => person.name)
/** Nobody is listed unless the project turned names on. */
const showsPeople = (d: PublicProjectPage) => d.people.members.length > 0

const since = (d: PublicProjectPage) => {
  const year = yearOf(d.project.startedAt)
  return year ? `since ${year}` : 'so far'
}

const FORMAL: Copy = {
  heroEyebrow: () => 'Restoration project report',
  heroHeadline: (d) => d.project.name,
  heroSubline: (d) => {
    const place = where(d)
    const start = yearOf(d.project.startedAt)
    const parts = [place, start ? `Recording interventions since ${start}.` : null]
    return parts.filter(Boolean).join('. ')
  },
  statLabels: {
    trees: 'Trees recorded',
    hectares: 'Hectares under work',
    sites: 'Sites',
    species: 'Species',
    plots: 'Monitoring plots',
    contributors: 'Contributors',
  },
  verificationHeadline: (d) =>
    evidence(
      d,
      'of the trees recorded one by one have a photograph.',
      'of the trees recorded one by one have a GPS position.',
    ),
  verificationLabels: { gps: 'GPS position', photo: 'Photograph', onSite: 'Captured on site' },
  narrativeLead: 'This is not an estimate. It is a record.',
  narrativeBody: (d) =>
    `The trees counted here were recorded by the people doing the work, with a place on the map and, where possible, a photograph. ${d.monitoring.remeasured > 0 ? 'Some of the same trees are measured again over time, and losses are recorded alongside survivals.' : ''}`.trim(),
  monitoringHeading: 'Survival and monitoring',
  monitoringSummary: (d) =>
    `${fmtCount(d.monitoring.remeasured, 'tree', 'trees')} remeasured across ${fmtCount(d.totals.sites, 'site', 'sites')}.`,
  monitoringNote:
    'Survival is counted on remeasured trees only. It is not estimated across the whole planting, and losses are included rather than removed from the total.',
  speciesHeading: 'Species planted',
  speciesSummary: (d) =>
    d.totals.speciesAssessed === 0
      ? null
      : `${fmtNum(d.totals.nativeSpecies)} of ${fmtNum(d.totals.speciesAssessed)} assessed species are native. ${fmtNum(d.totals.threatenedSpecies)} carry an IUCN threatened status.`,
  workHeading: 'What the work was',
  workOtherHeading: 'Work that plants no trees',
  timelineHeading: 'Trees recorded per quarter',
  timelineNote: 'Grouped by registration date.',
  mapHeading: 'Where the work is',
  mapCaption: (d) => {
    const country = countryName(d.project.country)
    if (!d.totals.sites) return ''
    return `${sitesAndArea(d, 'site', 'sites', ' across ')}${country ? ` in ${country}` : ''}.`
  },
  mapPrivacy: 'Site boundaries only. Individual tree positions are not published.',
  photosHeading: 'From the field',
  peopleHeading: (d) => `${fmtCount(d.people.count, 'person', 'people')} recorded this work`,
  // No consent is stored per person, so the page must not claim there is one.
  peopleConsentNote: (d) =>
    showsNames(d)
      ? 'The project chose to show names. People with a private profile appear as initials.'
      : showsPeople(d)
        ? 'People appear as initials only.'
        : 'Names are not shown on this page.',
  badgesHeading: 'Milestones',
  dataHeading: 'Check the data yourself',
  dataBody:
    'Everything on this page comes from records made in the field and is published unchanged. Site boundaries are released as GeoJSON, and every figure on the page as one JSON file.',
  shareHeading: 'Share this page',
  goalHeading: 'Progress against target',
  goalNote: (d) => `Target of ${fmtNum(d.project.target ?? 0)} trees.`,
  detailHeading: 'The detail',
  detailBody:
    'Every figure above, with the record behind it. Written for anyone checking the work rather than reading about it.',
  footerLine: () => 'Recorded with TreeMapper by Plant-for-the-Planet',
}

const WARM: Copy = {
  ...FORMAL,
  heroEyebrow: (d) => [d.project.name, countryName(d.project.country)].filter(Boolean).join(', '),
  heroHeadline: (d) =>
    d.totals.trees > 0
      ? `${fmtCount(d.totals.trees, 'tree', 'trees', fmtTrees(d.totals.trees))}, recorded in the field.`
      : d.project.name,
  heroSubline: (d) =>
    shorten(d.project.description ?? '', HERO_TEXT_MAX) ||
    `Restoration work ${countryName(d.project.country) ? `in ${countryName(d.project.country)}` : ''} ${since(d)}, recorded in the field by the people doing it.`
      .replace(/\s+/g, ' ')
      .trim(),
  statLabels: {
    trees: 'trees recorded',
    hectares: 'hectares coming back',
    sites: 'places we work',
    species: 'species planted',
    plots: 'monitoring plots',
    contributors: 'people doing the work',
  },
  verificationHeadline: (d) =>
    evidence(
      d,
      'of the trees recorded one by one have a photo.',
      'of the trees recorded one by one have a GPS position.',
    ),
  narrativeLead: 'This is not an estimate. It is a record.',
  narrativeBody: (d) =>
    `${
      d.people.count > 0 && d.totals.sites > 0
        ? `${fmtCount(d.people.count, 'person has', 'people have')} walked ${d.totals.sites === 1 ? 'this site' : `these ${fmtNum(d.totals.sites)} sites`} with a phone in hand. They mark`
        : 'The people doing this work mark'
    } where they plant and take photos where they can. ${d.monitoring.remeasured > 0 ? 'They go back to measure some of the same trees again, and record the ones that did not make it.' : ''}`.trim(),
  speciesHeading: 'What is growing here',
  speciesSummary: (d) =>
    d.totals.speciesAssessed === 0
      ? null
      : `${fmtNum(d.totals.nativeSpecies)} of ${fmtNum(d.totals.speciesAssessed)} assessed species are native to this ecoregion`,
  mapHeading: 'Where our work is',
  mapPrivacy: 'Site boundaries only. Exact tree positions stay private.',
  photosHeading: 'From the field',
  shareHeading: 'Pass it on',
  footerLine: () => 'Recorded with TreeMapper by Plant-for-the-Planet',
}

const SIMPLE: Copy = {
  ...FORMAL,
  heroEyebrow: () => 'Our tree goal',
  heroHeadline: (d) =>
    d.totals.trees > 0 ? `We planted ${fmtCount(d.totals.trees, 'tree', 'trees', fmtTrees(d.totals.trees))}!` : d.project.name,
  heroSubline: (d) => {
    const target = d.project.target
    if (target && target > 0) {
      const share = Math.min(100, Math.round((d.totals.trees / target) * 100))
      return `That is ${share}% of the way to our goal of ${fmtNum(target)}. We mark where we plant and take photos when we can.`
    }
    return 'We mark where we plant and take photos when we can.'
  },
  statLabels: {
    trees: 'trees we planted',
    hectares: 'hectares we look after',
    sites: 'places we planted',
    species: 'kinds of tree',
    plots: 'spots we check often',
    contributors: 'of us did the work',
  },
  verificationHeadline: (d) =>
    evidence(
      d,
      'of the trees we recorded one by one have a photo.',
      'of the trees we recorded one by one are on the map.',
    ),
  verificationLabels: { gps: 'on the map', photo: 'with a photo', onSite: 'added outdoors' },
  narrativeLead: 'We write down what we plant.',
  narrativeBody: (d) =>
    `${d.people.count > 1 ? `There are ${fmtNum(d.people.count)} of us. ` : ''}We plant trees, mark where they stand, and take photos when we can. ${d.monitoring.remeasured > 0 ? 'Later we come back to see how they are doing.' : ''}`.trim(),
  monitoringHeading: 'How our trees are doing',
  monitoringSummary: (d) => `We went back and checked ${fmtCount(d.monitoring.remeasured, 'tree', 'trees')}.`,
  monitoringNote:
    'We only count trees we went back to see. Trees that did not make it are counted too, because that is part of the story.',
  speciesHeading: 'Meet our trees',
  speciesSummary: (d) =>
    d.totals.speciesAssessed === 0
      ? null
      : `${fmtNum(d.totals.nativeSpecies)} of our ${fmtNum(d.totals.speciesAssessed)} checked kinds of tree grow here naturally`,
  workHeading: 'What we did',
  workOtherHeading: 'Other work we did',
  timelineHeading: 'Trees we planted over time',
  mapHeading: 'Where our forest is',
  mapCaption: (d) => (d.totals.sites ? `${sitesAndArea(d, 'place', 'places', ', ')}.` : ''),
  mapPrivacy:
    'The map shows the places we work. We keep the exact spot of each tree private so nobody can go and take them.',
  photosHeading: 'Days we will remember',
  peopleHeading: () => 'Our team',
  peopleConsentNote: (d) =>
    showsNames(d)
      ? 'Some of us show our name, others only their first letters. Everyone counts just the same.'
      : showsPeople(d)
        ? 'We show only the first letters of our names. Everyone counts just the same.'
        : 'We do not show our names here. Everyone counts just the same.',
  badgesHeading: 'What we have earned',
  dataHeading: 'See the numbers',
  dataBody:
    'All of this comes straight from what we wrote down outside. Anyone can download it and check.',
  shareHeading: 'Show someone our forest',
  goalHeading: 'Our tree goal',
  goalNote: (d) => {
    const target = d.project.target ?? 0
    const left = Math.max(0, target - d.totals.trees)
    return left > 0 ? `${fmtCount(left, 'tree', 'trees')} to go.` : 'We reached our goal.'
  },
  footerLine: () => 'Recorded with TreeMapper by Plant-for-the-Planet',
}

const BY_TONE: Record<Tone, Copy> = { formal: FORMAL, warm: WARM, simple: SIMPLE }

/**
 * The same shape as `Copy`, with every function already applied to the page
 * data. Blocks take this rather than `Copy`, for two reasons: a block should
 * not have to remember which strings need calling, and a client block (the
 * share row) cannot receive functions across the server boundary at all.
 */
export type ResolvedCopy = {
  [K in keyof Copy]: Copy[K] extends (data: PublicProjectPage) => infer R ? R : Copy[K]
}

export function resolveCopy(tone: Tone, data: PublicProjectPage): ResolvedCopy {
  const copy = BY_TONE[tone] ?? FORMAL
  const resolved: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(copy)) {
    resolved[key] = typeof value === 'function'
      ? (value as (data: PublicProjectPage) => unknown)(data)
      : value
  }
  return resolved as ResolvedCopy
}
