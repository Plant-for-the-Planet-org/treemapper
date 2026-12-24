import type { Feature } from '../types';
import { SiteVisual } from '../visuals';

export const projectSites: Feature = {
  slug: 'project-sites',
  title: 'Project sites',
  blurb: 'Mark each piece of land you work on, keep its records together and choose who can work there.',
  linkLabel: 'See project sites',
  Visual: SiteVisual,
  lead: 'Mark each piece of land you work on. Trees, work and plots are linked to their site, so your data stays in order as your project grows.',
  what: {
    title: 'What is a project site?',
    body: [
      'A site is the area on the map where your restoration work happens. One project can have many sites, for example farms, reserves or planting areas.',
      'You can link the trees, interventions and plots you record to a site. Sites also control which team members can work on that area.',
    ],
  },
  steps: [
    { title: 'Name the site', body: 'Give it a name and a status: Planting, Planted, Barren or Reforestation.' },
    {
      title: 'Mark the boundary',
      body: 'Draw it on the map, mark each corner as you walk with the app, or upload a file on the dashboard.',
    },
    { title: 'Save', body: 'TreeMapper works out the size of the land for you.' },
    { title: 'Choose the team', body: 'Select who can work on this site.' },
  ],
  record: {
    title: 'What you can record',
    items: [
      { title: 'Name and status', body: 'So your team finds the right site and sees its stage.' },
      { title: 'Boundary and area', body: 'The edge of the site on the map, and the size of the land inside it.' },
      { title: 'Team access', body: 'Who can work here. Useful when different teams work in different areas.' },
    ],
  },
  tables: [
    {
      title: 'Project, site, planting area or plot?',
      intro: 'All four are places on the map. This is how they differ.',
      columns: ['', 'Project', 'Project site', 'Planting area', 'Monitoring plot'],
      rows: [
        [
          'What it is',
          'The full initiative',
          'The land where work happens',
          'Where one planting took place',
          'A small area you measure again',
        ],
        ['How many', 'One per initiative', 'Many per project', 'Many per site', 'Many per project'],
        ['Used for', 'Team, goals and reports', 'Place and team access', 'Trees planted and counts', 'Measuring the same plants again'],
      ],
    },
  ],
  whenToUse: [
    'Before you record work, so you can link each record to its place.',
    'Again for each area where a different team works.',
    'To mark a small area you measure again and again, use Monitoring plots instead.',
  ],
  before: [
    'Create your project first.',
    'If you have the boundary as a file, keep it ready. KML and GeoJSON work, up to 10 MB.',
    'If you walk the border, wait for a good GPS signal and walk slowly.',
  ],
  where: {
    app: 'Draw the site on the map, or mark its corners as you walk the border.',
    dashboard: 'Draw the site on the map, or upload a boundary file.',
  },
  why: {
    intro: 'Every record needs a place. Sites keep your work in order.',
    points: [
      { title: 'Data sorted by place', body: 'See what happened on each piece of land.' },
      { title: 'The right access for each team', body: 'A partner works only on the site you give them.' },
      { title: 'Results site by site', body: 'Owners and admins can compare sites in the Data Explorer.' },
    ],
  },
  questions: [
    { q: 'Can one project have many sites?', a: 'Yes. Create as many as you need.' },
    { q: 'Can a partner see only one site?', a: 'Yes. You can give each person access to selected sites only.' },
  ],
  related: ['interventions', 'monitoring-plots', 'multiple-trees'],
};
