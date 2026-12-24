import type { Feature } from '../types';
import { InterventionsExtra } from '../extras/InterventionsExtra';
import { InterventionVisual } from '../visuals';

export const interventions: Feature = {
  slug: 'interventions',
  title: 'Interventions',
  blurb: 'Fencing, firebreaks, clearing, care. Record all the work on the land, not only the planting.',
  linkLabel: 'See interventions',
  Visual: InterventionVisual,
  lead: 'Planting is only one part of restoration. Record the fencing, firebreaks, clearing and care as well, each with its own place, date and photos.',
  what: {
    title: 'What is an intervention?',
    body: [
      'An intervention is any work you do on the land, at one place and one time. For example fencing, firebreaks, removing invasive plants, soil work or maintenance. Planting is an intervention too.',
      'You record each one as a point or as an area on the map.',
    ],
  },
  steps: [
    { title: 'Choose the work', body: 'Pick the type from the list in the app.' },
    { title: 'Choose the place', body: 'Select the project and the site.' },
    { title: 'Mark it on the map', body: 'Set the date, then mark one point or a whole area.' },
    { title: 'Add proof', body: 'Add photos and details, then save.' },
  ],
  Extra: InterventionsExtra,
  record: {
    title: 'What you can record',
    items: [
      { title: 'The basics', body: 'Type of work, date, project and site.' },
      { title: 'Place', body: 'One point, or an area on the map.' },
      { title: 'Photos and notes', body: 'They show what your team did.' },
      { title: 'Species and counts', body: 'When the work includes plants.' },
    ],
  },
  tables: [
    {
      title: 'Intervention, or Single and Multiple trees?',
      columns: ['', 'Intervention', 'Single or Multiple trees'],
      rows: [
        ['What it is', 'Any kind of work on the land', 'The two planting types'],
        ['Where in the app', 'Add menu, Intervention, then the type', 'Straight from the Add menu'],
        ['Example', 'Built a fence', 'Planted 200 trees'],
        ['Best for', 'Protection, care and other work', 'Planting, in the fewest taps'],
      ],
    },
  ],
  whenToUse: [
    'For any work on the land, such as fencing, firebreaks or removing invasive plants.',
    'For planting, use the shortcuts: Single trees and Multiple trees.',
  ],
  before: ['Create your project and your site.', 'To record past work, select the date when it happened.'],
  where: {
    app: 'Record work in the field, also with no signal.',
    dashboard: 'Add work on the web, check and approve records, upload old ones from a spreadsheet and download your data.',
  },
  why: {
    intro: 'Protection and care keep the trees alive. That work deserves a record too.',
    points: [
      { title: 'The full story', body: 'Show protection and care, not only planting.' },
      { title: 'Proof for each record', body: 'Every one has a place and a date, and can have photos.' },
      { title: 'Checked by your team', body: 'Admins can review and approve records on the dashboard.' },
    ],
  },
  questions: [
    { q: 'Can I record work from last week?', a: 'Yes. Select the date when the work happened.' },
    { q: 'Can we add our own fields?', a: 'Yes. Build a form on the dashboard, and it shows up with the types of work you choose.' },
    { q: 'Can I add old records?', a: 'Yes. Upload them from a spreadsheet on the dashboard.' },
  ],
  related: ['single-trees', 'multiple-trees', 'custom-forms'],
};
