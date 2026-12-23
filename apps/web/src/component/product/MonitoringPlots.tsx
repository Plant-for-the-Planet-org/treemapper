import Image, { type StaticImageData } from 'next/image';
import { GitCompare, Percent, Ruler } from 'lucide-react';
import plotGround from '@/assets/product-plot-ground.jpg';
import plotSatellite from '@/assets/product-plot-satellite.jpg';
import { IconTile, Pill, Section, SectionLead, SectionTitle, ctaPrimarySm, ctaSecondarySm } from './primitives';

const PLOT_TAGS = ['Circular plots', 'Rectangular plots', 'Plot Groups', 'Paired baselines', 'Remeasurement schedule'];

const WHAT_A_PLOT_TELLS = [
  {
    icon: Percent,
    title: 'Survival rate you can defend',
    body: 'Every tagged tree is alive, deceased or newly recruited at each visit, so the rate is counted rather than estimated.',
  },
  {
    icon: Ruler,
    title: 'Growth, not just presence',
    body: 'Height and diameter on the same trees over time show whether a stand is thriving or merely hanging on.',
  },
  {
    icon: GitCompare,
    title: 'A baseline to compare against',
    body: 'Pair a treated plot with an untouched control plot and your results read as a difference, not an isolated number.',
  },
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

export const PLOT_FROM_ABOVE: PlotView = {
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

export function PlotFigure({ view: { title, photo, alt, caption, legend } }: { view: PlotView }) {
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

export function MonitoringPlots() {
  return (
    <Section id="monitoring-plots" className="border-t border-tm-line bg-tm-cream">
      <div className="mb-9 max-w-[760px]">
        <SectionTitle className="mb-3.5">What is a monitoring plot, and what does it tell you about the forest?</SectionTitle>
        <SectionLead>
          A monitoring plot is a small area you measure again and again, in the same place, on a schedule. Instead of
          guessing what happened across a hundred hectares, you measure a few square metres properly and let the plot
          speak for the stand around it. It is the difference between a planting number and a survival rate.
        </SectionLead>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <PlotFigure view={PLOT_ON_THE_GROUND} />
        <PlotFigure view={PLOT_FROM_ABOVE} />
      </div>

      <div className="mt-4 flex flex-wrap gap-2.5">
        {PLOT_TAGS.map(tag => (
          <Pill key={tag}>{tag}</Pill>
        ))}
      </div>

      <h3 className="mt-12 mb-[18px] text-xl font-extrabold text-tm-ink">What a plot lets you say about the forest</h3>
      <div className="grid gap-px overflow-hidden rounded-[12px] border border-tm-rule bg-tm-rule md:grid-cols-3">
        {WHAT_A_PLOT_TELLS.map(({ icon: Icon, title, body }) => (
          <div key={title} className="bg-white p-5">
            <IconTile className="mb-3 size-9">
              <Icon className="size-[18px] text-tm-ink" />
            </IconTile>
            <h4 className="mb-1.5 text-sm font-extrabold text-tm-ink">{title}</h4>
            <p className="text-[13px] leading-[1.6] text-tm-body">{body}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between lg:gap-11">
        <p className="max-w-[620px] text-sm leading-[1.7] text-tm-body">
          Plots also give you canopy cover and natural regeneration, remeasurement reminders, and the ground truth a
          satellite or drone analysis needs to be calibrated against.
        </p>
        <div className="flex shrink-0 flex-wrap gap-3">
          <a
            href="https://docs.treemapper.app/en"
            target="_blank"
            rel="noopener noreferrer"
            className={ctaPrimarySm()}
          >
            How monitoring plots work
          </a>
          <a href="#dashboard" className={ctaSecondarySm()}>
            Create your first plot
          </a>
        </div>
      </div>
    </Section>
  );
}
