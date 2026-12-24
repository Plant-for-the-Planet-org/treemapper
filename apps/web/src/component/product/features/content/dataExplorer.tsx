import type { Feature } from '../types';
import { DataExplorerVisual } from '../visuals';

export const dataExplorer: Feature = {
  slug: 'data-explorer',
  title: 'Data Explorer',
  blurb: 'Charts, maps and exports from your own records, to help you decide what to do next.',
  linkLabel: 'See the Data Explorer',
  Visual: DataExplorerVisual,
  lead: 'Look at your records as charts, maps and tables. See what was planted, where and when, and take the data with you.',
  what: {
    title: 'What is the Data Explorer?',
    body: [
      'The Data Explorer turns your records into answers. Choose a time range, and see how much was planted, which species you use most and where the work happened.',
      'When you need more, export the data and open it in Excel, R, Python or your GIS.',
    ],
  },
  steps: [
    { title: 'Choose the dates', body: 'The last 30 days, a year, everything, or your own range.' },
    { title: 'Look at the charts', body: 'See trees planted by day, week, month or year.' },
    { title: 'Go to the map', body: 'Filter by site and species, and click an area for its details.' },
    { title: 'Export', body: 'Download the records, or a single chart for your report.' },
  ],
  record: {
    title: 'What you can find out',
    items: [
      { title: 'Overview', body: 'Trees planted over time, and the total as it grows.' },
      { title: 'Map', body: 'Where the work happened. Darker areas were planted more densely.' },
      { title: 'Species', body: 'Your 15 most used species, and a table with the share of each.' },
      { title: 'Team', body: 'Members, their roles and when they were last active.' },
      { title: 'Sites', body: 'Area and status of each site.' },
      { title: 'Export', body: 'Excel, CSV or JSON, with or without sample trees.' },
    ],
  },
  tables: [
    {
      title: 'Which file should I choose?',
      columns: ['', 'Best for'],
      rows: [
        ['Excel', 'Reports and tables. It comes with a sheet that explains the columns.'],
        ['CSV', 'R, Python and other analysis tools.'],
        ['JSON', 'Developers and your own systems.'],
        ['Chart as PNG or SVG', 'A picture for a presentation or report.'],
      ],
    },
  ],
  whenToUse: [
    'Before a planting season, to see where trees or species are missing.',
    'When a report is due.',
    'To check a number someone asks about.',
  ],
  before: [
    'You need to be an owner or admin of the project.',
    'Ask your team to sync first, so the numbers are complete.',
    'For a very large project, export a shorter time range at a time.',
  ],
  where: {
    app: 'Collects the records.',
    dashboard: 'Explore and export them. You find it under “Analyse”.',
  },
  why: {
    intro: 'You already collected the data. This is where it starts to work for you.',
    points: [
      { title: 'Decide with facts', body: 'See what worked last season before you plan the next one.' },
      { title: 'Reports in minutes', body: 'Take a chart or a table straight into your document.' },
      { title: 'Nothing locked in', body: 'It is your data, and you can export it at any time.' },
    ],
  },
  questions: [
    { q: 'Can I open the data in QGIS or ArcGIS?', a: 'Yes. In the app you can save a single record as GeoJSON, ready for both. The exports here also hold the shape of each record.' },
    {
      q: 'Are records that wait for approval counted?',
      a: 'Not in the charts and the map. They show published records only.',
    },
    {
      q: 'Are monitoring plots included?',
      a: 'Not yet. You find the results of each plot on its own page in the dashboard.',
    },
  ],
  related: ['dashboard', 'impact-page', 'monitoring-plots'],
};
