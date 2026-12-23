import type { FeatureSlug } from '../routes';
import { GarminVisual, PlotVisual, TeamVisual } from './visuals';

export interface Feature {
  slug: FeatureSlug;
  title: string;
  blurb: string;
  linkLabel: string;
  Visual: React.ComponentType<{ priority?: boolean }>;
}

/** Each one has a card on the product page and a page of its own. */
export const FEATURES: Feature[] = [
  {
    slug: 'monitoring-plots',
    title: 'Monitoring plots',
    blurb: 'Measure the same trees in the same small area on every visit, and see how they grow over time.',
    linkLabel: 'See monitoring plots',
    Visual: PlotVisual,
  },
  {
    slug: 'team',
    title: 'Team',
    blurb: 'Bring your whole field team into one project, with the right access for each person.',
    linkLabel: 'See team features',
    Visual: TeamVisual,
  },
  {
    slug: 'garmin-gps',
    title: 'Garmin GPS',
    blurb: 'Use the Garmin your team already trusts, and keep that position on the record.',
    linkLabel: 'See Garmin GPS',
    Visual: GarminVisual,
  },
];
