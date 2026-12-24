import type { Feature } from '../types';
import { PatrolVisual } from '../visuals';

export const patrol: Feature = {
  slug: 'patrol',
  title: 'Patrol',
  blurb: 'Walk your land with the phone in your pocket. The route, distance and photos are recorded for you.',
  linkLabel: 'See patrol',
  note: 'Needs TreeMapper 3.0.10 or later',
  Visual: PatrolVisual,
  lead: 'Show that someone was there. Start a patrol, put the phone in your pocket and walk. TreeMapper records the route, distance, time and photos.',
  what: {
    title: 'What is a patrol?',
    body: [
      'A patrol is a walk or drive through your project, recorded as a line on the map. Rangers and field teams use it to show which parts of the land they checked, and what they saw.',
      'It keeps recording with the phone locked or another app open, and it needs no signal.',
    ],
  },
  steps: [
    { title: 'Start', body: 'Open the Add menu, tap “Patrol”, choose a site if you like and tap “Start patrol”.' },
    { title: 'Walk', body: 'Put the phone away. The route is recorded as you move.' },
    { title: 'Take photos', body: 'Photograph what you find and add a short note. Each photo is pinned to its place.' },
    { title: 'End and upload', body: 'Tap “End patrol”. When you are online, tap “Upload patrols”.' },
  ],
  record: {
    title: 'What you can record',
    items: [
      { title: 'Route', body: 'A new point about every 10 metres. Weak GPS readings are left out.' },
      { title: 'Time and distance', body: 'You see both live while you walk.' },
      { title: 'Photos with notes', body: 'Each one keeps its place, its time and your note.' },
      { title: 'Patrol notes', body: 'Write a summary before you upload.' },
    ],
  },
  tables: [
    {
      title: 'Patrol or Fire Patrol?',
      intro: 'TreeMapper has both, and they do different jobs.',
      columns: ['', 'Patrol', 'Fire Patrol'],
      rows: [
        ['What it is', 'The route you walked', 'A type of intervention'],
        ['On the map', 'A line, with photo pins', 'An area or a whole site'],
        ['Records', 'Distance, time, photos and notes', 'Number of people and working hours'],
        ['Best for', 'Showing where you went', 'Reporting the effort of a fire team'],
      ],
    },
  ],
  whenToUse: [
    'To check fences, firebreaks or young trees.',
    'To look for signs of fire, grazing or cutting.',
    'To show partners how often your land is visited.',
  ],
  before: [
    'Allow TreeMapper to use your location, also in the background.',
    'Wait for a good GPS signal before you start.',
    'Charge your phone. Recording a long route uses battery.',
  ],
  where: {
    app: 'Record patrols, add photos and notes, upload them, or share a route as GeoJSON.',
    dashboard: 'See routes, photos and notes on the map, with totals for patrols, distance, time and people.',
  },
  why: {
    intro: 'Protection is hard to prove, because success means that nothing happened.',
    points: [
      { title: 'Shows the work', body: 'Every patrol has a route, a date and a length.' },
      { title: 'Finds the gaps', body: 'On the map you see which parts of the land were not visited.' },
      { title: 'Easy in the field', body: 'One tap to start. No form to fill while you walk.' },
    ],
  },
  questions: [
    { q: 'Does it work without signal?', a: 'Yes. The patrol is saved on your phone. You upload it when you are online.' },
    {
      q: 'Can the office follow a patrol live?',
      a: 'No. A patrol shows on the dashboard only after the person ends it and uploads it.',
    },
    {
      q: 'Who can see a patrol?',
      a: 'Owners and admins see all patrols in the project. Contributors see only their own.',
    },
  ],
  related: ['interventions', 'project-sites', 'devices'],
};
