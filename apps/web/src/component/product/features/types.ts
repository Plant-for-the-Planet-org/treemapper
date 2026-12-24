import type { FeatureSlug } from '../routes';

export interface Point {
  title: string;
  body: string;
}

export interface FeatureTable {
  title: string;
  intro?: string;
  /** Column heads. The first one names the row labels and may be empty. */
  columns: string[];
  rows: string[][];
}

/**
 * Everything a feature page says. The words follow the team's Notion page
 * "TreeMapper Feature Pages" where it has text for the feature, and what the
 * app and dashboard do today for the rest. Check the product before you add a
 * claim here.
 */
export interface Feature {
  slug: FeatureSlug;
  title: string;
  /** One or two short sentences for the card. */
  blurb: string;
  linkLabel: string;
  /** Shown under the title, for example the app version a feature needs. */
  note?: string;
  Visual: React.ComponentType<{ priority?: boolean }>;

  lead: string;
  what: { title: string; body: string[] };
  steps: Point[];
  /** Sections only this feature has. They come right after the steps. */
  Extra?: React.ComponentType;
  record: { title: string; intro?: string; items: Point[] };
  tables?: FeatureTable[];
  whenToUse: string[];
  before: string[];
  where: { app: string; dashboard: string };
  why: { intro: string; points: Point[] };
  questions: { q: string; a: string }[];
  related: FeatureSlug[];
}
