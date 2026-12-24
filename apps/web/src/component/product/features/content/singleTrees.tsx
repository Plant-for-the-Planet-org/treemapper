import type { Feature } from '../types';
import { SingleTreeVisual } from '../visuals';

export const singleTrees: Feature = {
  slug: 'single-trees',
  title: 'Single trees',
  blurb: 'Give one tree its own record: exact place, species, photo, height, and every visit after that.',
  linkLabel: 'See single trees',
  Visual: SingleTreeVisual,
  lead: 'Give each tree its own record from the day you plant it, with its exact place, species, photo and size. Then follow it for years.',
  what: {
    title: 'What is Single trees?',
    body: [
      'Single trees records one tree at its exact place. You add the species, a photo, the height and the trunk diameter.',
      'Later you can measure the tree again. TreeMapper keeps each measurement, so you see the full history of the tree.',
    ],
  },
  steps: [
    { title: 'Mark the place', body: 'Put the tree on the map. The app shows how accurate your GPS is.' },
    { title: 'Select the species', body: 'Search a list of about 60,000 species, also with no signal.' },
    { title: 'Take a photo', body: 'Show the whole tree.' },
    { title: 'Add its size', body: 'Enter the height and trunk diameter, check the summary and save.' },
  ],
  record: {
    title: 'What you can record',
    items: [
      { title: 'The basics', body: 'Place, date and project.' },
      { title: 'Species', body: 'From a list of about 60,000 names.' },
      { title: 'Photo', body: 'Shows the tree at that place and time.' },
      {
        title: 'Height and diameter',
        body: 'Measure a small tree at its base, and a taller one at breast height (DBH). Metres and centimetres, or feet and inches.',
      },
      { title: 'Tag number', body: 'Matches the record to a tag on the tree.' },
      {
        title: 'Every later visit',
        body: 'Measure again, or mark the tree as dead and say why: drought, fire, flood, disease or other.',
      },
    ],
  },
  tables: [
    {
      title: 'Single trees or Multiple trees?',
      columns: ['', 'Single trees', 'Multiple trees'],
      rows: [
        ['How many', 'One tree', 'Many trees'],
        ['On the map', 'One point', 'An area'],
        ['Measured one by one?', 'Yes', 'Only the sample trees you select'],
        ['Best for', 'Following each tree', 'Recording a whole planting'],
      ],
    },
  ],
  whenToUse: [
    'When you want to follow each tree, for example a street tree or a school planting.',
    'For many trees in one area, use Multiple trees.',
    'To measure the same plants in a small sample area, use Monitoring plots.',
  ],
  before: [
    'Turn on location and wait for a good GPS signal.',
    'Sign in and select your project, so the tree goes to your team’s data.',
  ],
  where: {
    app: 'Record trees and measure them in the field.',
    dashboard: 'See and edit trees with their full history, upload old records and download your data.',
  },
  why: {
    intro: 'A tree that was planted is a promise. A tree with a history is proof.',
    points: [
      { title: 'Proof for every tree', body: 'A photo, a place and a date for each one.' },
      { title: 'A growth history', body: 'Every measurement is kept, ready to show to funders.' },
      { title: 'Survival you can count', body: 'Dead trees are recorded too.' },
    ],
  },
  questions: [
    {
      q: 'Can I measure the same tree again?',
      a: 'Yes. Upload the tree first. Then open it and tap the measure icon. TreeMapper keeps each visit.',
    },
    { q: 'When should I measure again?', a: 'You decide what fits your project. Once a year at the same time is a good start.' },
    {
      q: 'Does it work without signal?',
      a: 'Yes. The tree is saved on your phone, and you sync it when you are online again.',
    },
  ],
  related: ['multiple-trees', 'monitoring-plots', 'garmin-gps'],
};
