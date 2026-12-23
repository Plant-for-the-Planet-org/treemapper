/**
 * Where the product page lives. The feature pages sit under it, so when the
 * page moves off this preview address, change this and move the route folder.
 */
export const PRODUCT_PAGE_PATH = '/dashboard/productpage';

export type FeatureSlug = 'monitoring-plots' | 'team' | 'garmin-gps';

export const featurePath = (slug: FeatureSlug) => `${PRODUCT_PAGE_PATH}/${slug}`;
