import Image, { type StaticImageData } from 'next/image';
import plotGround from '@/assets/product-plot-ground.jpg';
import plotSatellite from '@/assets/product-plot-satellite.jpg';
import { Section, SectionLead, SectionTitle } from '../../primitives';

const RESULTS = [
  { title: 'Survival rate', body: 'How many of the plants you tagged are still alive.' },
  { title: 'Growth', body: 'Height and diameter of each plant, visit after visit.' },
  { title: 'Density', body: 'Living stems per hectare, worked out from the plot size.' },
  { title: 'Species', body: 'How many species grow in the plot, and how they are spread.' },
];

interface PlotView {
  title: string;
  photo: StaticImageData;
  alt: string;
  caption: string;
  legend?: { label: string; color: string }[];
}

/**
 * One plot, seen two ways. The plot outline, tree tags and labels are part of
 * the pictures, so show them whole: never crop them or draw over them.
 */
const PLOT_ON_THE_GROUND: PlotView = {
  title: 'On the ground',
  photo: plotGround,
  alt: 'A man stands by a tree in a planted forest. A line marks the edge of a monitoring plot with a 10 m radius, a flag marks its centre, and four trees carry numbers.',
  caption: 'You mark the centre once and number the trees, so every visit measures the same ones.',
};

const PLOT_FROM_ABOVE: PlotView = {
  title: 'From above',
  photo: plotSatellite,
  alt: 'Satellite image of a forest with a small circle on it, shown larger beside it: a monitoring plot with a 10 m radius, its centre, and dots for 13 planted trees and 3 recruits.',
  caption: 'A small circle in a large forest. Each dot is a tree you measure.',
  // The dot colours are the ones the app uses for plot trees.
  legend: [
    { label: 'Planted', color: '#007A49' },
    { label: 'Recruit (grew by itself)', color: '#2F80ED' },
  ],
};

function PlotFigure({ view: { title, photo, alt, caption, legend } }: { view: PlotView }) {
  return (
    <figure className="flex flex-col overflow-hidden rounded-[12px] border border-tm-rule bg-white">
      <Image src={photo} alt={alt} sizes="(min-width: 1024px) 572px, 100vw" className="h-auto w-full" />
      <figcaption className="p-5">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <h3 className="text-[15px] font-extrabold text-tm-ink">{title}</h3>
          {legend && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {legend.map(({ label, color }) => (
                <li key={label} className="flex items-center gap-1.5 text-[12px] font-bold text-tm-body">
                  <span className="size-2.5 rounded-full" style={{ background: color }} />
                  {label}
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="text-[13px] leading-[1.6] text-tm-body">{caption}</p>
      </figcaption>
    </figure>
  );
}

export function MonitoringPlotsExtra() {
  return (
    <>
      <Section className="bg-white">
        <SectionTitle className="mb-8">One plot, seen two ways</SectionTitle>
        <div className="grid gap-6 lg:grid-cols-2">
          <PlotFigure view={PLOT_ON_THE_GROUND} />
          <PlotFigure view={PLOT_FROM_ABOVE} />
        </div>
      </Section>

      <Section className="bg-tm-mist">
        <SectionTitle className="mb-3.5">What you see on the dashboard</SectionTitle>
        <SectionLead className="mb-7 max-w-[640px]">
          Each plot gets its own page with a map of its plants and these results, worked out for you.
        </SectionLead>
        <dl className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
          {RESULTS.map(({ title, body }) => (
            <div key={title}>
              <dt className="mb-1 text-base font-extrabold text-tm-ink">{title}</dt>
              <dd className="text-[15px] leading-[1.6] text-tm-body">{body}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </>
  );
}
