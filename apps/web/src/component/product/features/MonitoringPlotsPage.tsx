'use client';

import { FlaskConical, FolderOpen, Leaf } from 'lucide-react';
import { PLOT_FROM_ABOVE, PlotFigure } from '../MonitoringPlots';
import { Section, SectionLead, SectionTitle } from '../primitives';
import { FeaturePage, InfoGrid, Steps } from './FeaturePage';

const STEPS = [
  {
    title: 'Set up the plot',
    body: 'Pick a circle or a rectangle, give it a name and enter its size in metres.',
  },
  {
    title: 'Mark the centre',
    body: 'Stand in the middle and place the centre on the map. A post in the ground helps you find it next time.',
  },
  {
    title: 'Add the plants',
    body: 'Give each one a tag, then record its species, height, diameter and where it stands.',
  },
  {
    title: 'Come back and measure',
    body: 'Open the same plant, enter the new size, or mark that it died. Every visit stays in its history.',
  },
];

const EXTRAS = [
  {
    icon: FlaskConical,
    title: 'Control plots',
    body: 'Mark a plot you did not plant as a control. It shows what would have grown there without you.',
  },
  {
    icon: FolderOpen,
    title: 'Plot groups',
    body: 'Put plots that belong together in one group, for example all plots on one site.',
  },
  {
    icon: Leaf,
    title: 'More than trees',
    body: 'Record canopy cover and soil moisture for the plot, and add photos on each visit.',
  },
];

const RESULTS = [
  { title: 'Survival rate', body: 'How many of the plants you tagged are still alive.' },
  { title: 'Growth', body: 'Height and diameter of each plant, visit after visit.' },
  { title: 'Density', body: 'Living stems per hectare, worked out from the plot size.' },
  { title: 'Species', body: 'How many species grow in the plot, and how they are spread.' },
];

export function MonitoringPlotsPage() {
  return (
    <FeaturePage
      slug="monitoring-plots"
      lead="Measure the same trees in the same small area on every visit, and see how they grow over time. A few square metres, measured well, tell you how the forest around them is doing."
    >
      <Section className="bg-white">
        <SectionTitle className="mb-8">How it works</SectionTitle>
        <Steps steps={STEPS} />
      </Section>

      <Section className="bg-tm-mist" innerClassName="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
        <div>
          <SectionTitle className="mb-3.5">What you see on the dashboard</SectionTitle>
          <SectionLead className="mb-6">
            Each plot gets its own page with a map of its plants and these results, worked out for you.
          </SectionLead>
          <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {RESULTS.map(({ title, body }) => (
              <div key={title}>
                <dt className="mb-1 text-[15px] font-extrabold text-tm-ink">{title}</dt>
                <dd className="text-sm leading-[1.6] text-tm-body">{body}</dd>
              </div>
            ))}
          </dl>
        </div>
        <PlotFigure view={PLOT_FROM_ABOVE} />
      </Section>

      <Section className="bg-white">
        <SectionTitle className="mb-8">Made for real field studies</SectionTitle>
        <InfoGrid items={EXTRAS} />
        <p className="mt-6 max-w-[720px] text-base leading-[1.65] text-tm-body">
          Already have plot data in a spreadsheet? Create the plot on the dashboard and import your plants from a CSV
          file.
        </p>
      </Section>
    </FeaturePage>
  );
}
