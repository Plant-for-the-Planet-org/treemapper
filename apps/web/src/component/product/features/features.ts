import type { FeatureSlug } from '../routes';
import { customForms } from './content/customForms';
import { dashboard } from './content/dashboard';
import { dataExplorer } from './content/dataExplorer';
import { devices } from './content/devices';
import { garminGps } from './content/garminGps';
import { impactPage } from './content/impactPage';
import { interventions } from './content/interventions';
import { monitoringPlots } from './content/monitoringPlots';
import { multipleTrees } from './content/multipleTrees';
import { patrol } from './content/patrol';
import { projectSites } from './content/projectSites';
import { singleTrees } from './content/singleTrees';
import { team } from './content/team';
import type { Feature } from './types';

const BY_SLUG: Record<FeatureSlug, Feature> = {
  'monitoring-plots': monitoringPlots,
  'garmin-gps': garminGps,
  team,
  interventions,
  'project-sites': projectSites,
  'single-trees': singleTrees,
  'multiple-trees': multipleTrees,
  patrol,
  dashboard,
  'impact-page': impactPage,
  'custom-forms': customForms,
  devices,
  'data-explorer': dataExplorer,
};

/** Each one has a card in the slider and a page of its own, in this order. */
export const FEATURES: Feature[] = Object.values(BY_SLUG);

export const getFeature = (slug: FeatureSlug) => BY_SLUG[slug];
