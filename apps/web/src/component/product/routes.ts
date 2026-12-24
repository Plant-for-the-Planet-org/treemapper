/**
 * Where the product page lives. The feature and story pages sit under it, so
 * when the page moves off this preview address, change this and move the route
 * folder.
 */
export const PRODUCT_PAGE_PATH = '/dashboard/productpage';

/**
 * True while the page is at its preview address, behind the team-only gate.
 * Draft stories show only then. It follows the path on purpose: moving the page
 * to its public address hides every draft, with no second switch to remember.
 */
export const IS_PREVIEW = PRODUCT_PAGE_PATH.startsWith('/dashboard/');

export const FEATURE_SLUGS = [
  'monitoring-plots',
  'garmin-gps',
  'team',
  'interventions',
  'project-sites',
  'single-trees',
  'multiple-trees',
  'patrol',
  'dashboard',
  'impact-page',
  'custom-forms',
  'devices',
  'data-explorer',
] as const;

export type FeatureSlug = (typeof FEATURE_SLUGS)[number];

export const featurePath = (slug: FeatureSlug) => `${PRODUCT_PAGE_PATH}/${slug}`;

export const storyPath = (slug: string) => `${PRODUCT_PAGE_PATH}/stories/${slug}`;
