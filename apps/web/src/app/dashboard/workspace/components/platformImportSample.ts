/**
 * SAMPLE DATA for the "Import from Platform" POC.
 *
 * Every organization, email, project, figure and boundary in this file is
 * invented. Emails use the reserved example.org domain so none can reach a
 * real inbox. The Platform has no endpoint that lists all projects yet (the
 * migration can only ask for one person's projects), so the POC browses this
 * list instead. Delete this file once a real Platform call replaces it.
 */

import type { GeoJsonLike } from './platformShared';

export interface PlatformOrg {
  id: string;
  name: string;
  email: string;
  country: string;
}

export interface PlatformSite {
  id: string;
  name: string;
  geometry: GeoJsonLike;
}

export interface PlatformProject {
  /** The Platform's id. An imported project keeps it, as migrated projects do. */
  id: string;
  orgId: string;
  name: string;
  country: string;
  classification: string;
  target: number;
  treesPlanted: number;
  /** A project with this Platform id already exists in TreeMapper. */
  inTreeMapper: boolean;
  sites: PlatformSite[];
  speciesCount: number;
  interventionCount: number;
  imageCount: number;
}

const polygon = (ring: [number, number][]): GeoJsonLike => ({
  type: 'Polygon',
  coordinates: [[...ring, ring[0]]],
});

export const SAMPLE_PLATFORM_ORGS: PlatformOrg[] = [
  { id: 'sample-org-mangrove', name: 'Example Mangrove Collective', email: 'team@mangrove.example.org', country: 'MX' },
  { id: 'sample-org-highland', name: 'Example Highland Trust', email: 'hello@highland.example.org', country: 'KE' },
  { id: 'sample-org-savanna', name: 'Example Savanna Network', email: 'info@savanna.example.org', country: 'GH' },
];

export const SAMPLE_PLATFORM_PROJECTS: PlatformProject[] = [
  {
    id: 'sample-proj-coastal-belt',
    orgId: 'sample-org-mangrove',
    name: 'Coastal mangrove belt',
    country: 'MX',
    classification: 'mangroves',
    target: 50000,
    treesPlanted: 21400,
    inTreeMapper: false,
    speciesCount: 6,
    interventionCount: 184,
    imageCount: 12,
    sites: [
      {
        id: 'sample-site-north-shore',
        name: 'North shore',
        geometry: polygon([[-87.512, 20.641], [-87.498, 20.645], [-87.489, 20.637], [-87.493, 20.628], [-87.507, 20.626]]),
      },
      {
        id: 'sample-site-estuary',
        name: 'Estuary flats',
        geometry: polygon([[-87.47, 20.612], [-87.455, 20.615], [-87.452, 20.603], [-87.466, 20.598]]),
      },
    ],
  },
  {
    id: 'sample-proj-lagoon-edge',
    orgId: 'sample-org-mangrove',
    name: 'Lagoon edge restoration',
    country: 'MX',
    classification: 'natural-regeneration',
    target: 12000,
    treesPlanted: 3100,
    inTreeMapper: true,
    speciesCount: 4,
    interventionCount: 37,
    imageCount: 5,
    sites: [
      {
        id: 'sample-site-lagoon',
        name: 'Lagoon edge',
        geometry: polygon([[-87.43, 20.59], [-87.419, 20.594], [-87.414, 20.585], [-87.425, 20.58]]),
      },
    ],
  },
  {
    id: 'sample-proj-ridge-agroforestry',
    orgId: 'sample-org-highland',
    name: 'Ridge agroforestry',
    country: 'KE',
    classification: 'agroforestry',
    target: 80000,
    treesPlanted: 46250,
    inTreeMapper: false,
    speciesCount: 14,
    interventionCount: 412,
    imageCount: 30,
    sites: [
      {
        id: 'sample-site-upper-ridge',
        name: 'Upper ridge',
        geometry: polygon([[37.012, -0.441], [37.026, -0.438], [37.031, -0.449], [37.02, -0.457], [37.01, -0.452]]),
      },
      {
        id: 'sample-site-valley',
        name: 'Valley terraces',
        geometry: polygon([[37.04, -0.462], [37.052, -0.459], [37.055, -0.471], [37.043, -0.474]]),
      },
      {
        id: 'sample-site-spring',
        name: 'Spring catchment',
        geometry: polygon([[37.061, -0.43], [37.07, -0.428], [37.074, -0.437], [37.066, -0.442], [37.059, -0.438]]),
      },
    ],
  },
  {
    id: 'sample-proj-school-woodlots',
    orgId: 'sample-org-highland',
    name: 'School woodlots',
    country: 'KE',
    classification: 'urban-planting',
    target: 3000,
    treesPlanted: 1180,
    inTreeMapper: false,
    speciesCount: 5,
    interventionCount: 22,
    imageCount: 9,
    sites: [
      {
        id: 'sample-site-school',
        name: 'Primary school plot',
        geometry: polygon([[36.981, -0.402], [36.984, -0.402], [36.984, -0.405], [36.981, -0.405]]),
      },
    ],
  },
  {
    id: 'sample-proj-riverbank',
    orgId: 'sample-org-savanna',
    name: 'Riverbank buffer strips',
    country: 'GH',
    classification: 'large-scale-planting',
    target: 25000,
    treesPlanted: 9800,
    inTreeMapper: false,
    speciesCount: 9,
    interventionCount: 96,
    imageCount: 14,
    sites: [
      {
        id: 'sample-site-east-bank',
        name: 'East bank',
        geometry: polygon([[-1.63, 6.702], [-1.621, 6.708], [-1.614, 6.7], [-1.622, 6.694]]),
      },
      {
        id: 'sample-site-west-bank',
        name: 'West bank',
        geometry: polygon([[-1.645, 6.698], [-1.637, 6.705], [-1.633, 6.697], [-1.641, 6.69]]),
      },
    ],
  },
];
