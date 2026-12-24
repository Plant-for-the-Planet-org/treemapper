import type { Feature } from '../types';
import { MultipleTreesVisual } from '../visuals';

export const multipleTrees: Feature = {
  slug: 'multiple-trees',
  title: 'Multiple trees',
  blurb: 'Record a whole planting once: the area, the species and how many trees of each.',
  linkLabel: 'See multiple trees',
  Visual: MultipleTreesVisual,
  lead: 'Record a big planting once: the area, the species and how many of each. A few sample trees then show how the whole planting grows.',
  what: {
    title: 'What is Multiple trees?',
    body: [
      'Multiple trees records a full planting in one record. You mark the area, then add each species and the number of trees.',
      'You can also select some sample trees. You measure only these over time, so you do not have to measure every tree.',
    ],
  },
  steps: [
    { title: 'Mark the area', body: 'Tap “Mark Point” at each corner, or tap “Track” and walk along the edge.' },
    { title: 'Add the species', body: 'Enter each species and the number of trees you planted.' },
    {
      title: 'Add sample trees',
      body: 'Optional: pick a few trees inside the area, with place, size, photo and tag number.',
    },
    { title: 'Check and save', body: 'Look at the summary, then save.' },
  ],
  record: {
    title: 'What you can record',
    items: [
      { title: 'Planting area', body: 'The app works out its size in hectares.' },
      { title: 'The basics', body: 'Date, project and site.' },
      { title: 'Species and counts', body: 'The number of trees for each species.' },
      { title: 'Sample trees', body: 'Measurements and photos of a few trees show how the planting grows.' },
      { title: 'Your own fields', body: 'Your organisation can add its own form.' },
    ],
  },
  tables: [
    {
      title: 'Multiple trees or Single trees?',
      columns: ['', 'Multiple trees', 'Single trees'],
      rows: [
        ['How many', 'Many trees', 'One tree'],
        ['On the map', 'An area', 'One point'],
        ['Measured one by one?', 'Only the sample trees you select', 'Yes'],
        ['Best for', 'Recording a whole planting', 'Following each tree'],
      ],
    },
  ],
  whenToUse: [
    'When you planted many trees in one place.',
    'To follow every tree, use Single trees.',
    'To mark the land where you work, use Project sites.',
  ],
  before: [
    'Create your project. Adding a site is optional.',
    'Count how many trees of each species you planted.',
    'If you walk the edge, wait for a good GPS signal and walk slowly.',
  ],
  where: {
    app: 'Record plantings in the field.',
    dashboard: 'See plantings on the map, upload old ones from a spreadsheet and download your data.',
  },
  why: {
    intro: 'Record a big planting once, and get the numbers your reports need.',
    points: [
      { title: 'Area and tree counts', body: 'The app works out the size of the area for you.' },
      { title: 'Growth without measuring every tree', body: 'Your sample trees show how the planting is doing.' },
      { title: 'A clear record', body: 'Each planting has a place and a date.' },
    ],
  },
  questions: [
    { q: 'Do I have to measure every tree?', a: 'No. Measure some sample trees and follow them over time.' },
    {
      q: 'How many sample trees should I add?',
      a: 'That is up to you. We suggest 10 to 12, with at least one for each species.',
    },
    {
      q: 'Can I change the area later?',
      a: 'Yes, before you save it. After that, an owner or admin can edit it on the dashboard.',
    },
    {
      q: 'Can I add plantings from before?',
      a: 'Yes. Select the date of the planting, or upload old ones from a spreadsheet on the dashboard.',
    },
  ],
  related: ['single-trees', 'project-sites', 'monitoring-plots'],
};
