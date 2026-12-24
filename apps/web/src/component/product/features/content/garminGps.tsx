import type { Feature } from '../types';
import { GarminGpsExtra } from '../extras/GarminGpsExtra';
import { GarminVisual } from '../visuals';

export const garminGps: Feature = {
  slug: 'garmin-gps',
  title: 'Garmin GPS',
  blurb: 'Use the Garmin your team already trusts, and keep that position on the record.',
  linkLabel: 'See Garmin GPS',
  note: 'Needs TreeMapper 3.0.8 or later',
  Visual: GarminVisual,
  lead: 'Use the Garmin your team already trusts, and keep that position on the record. It sends its live position straight to TreeMapper on your phone.',
  what: {
    title: 'What is Garmin GPS?',
    body: [
      'Garmin GPS connects a handheld Garmin to the TreeMapper app. The Garmin sends its position to your phone, and you use it to mark a tree, a corner of an area, a site or a plot.',
      'Your Garmin needs the free TreeMapper GPS app from the Connect IQ store. It works with TreeMapper on Android and iPhone.',
    ],
  },
  steps: [
    { title: 'Open TreeMapper GPS', body: 'Start it on your Garmin and keep the Garmin near you.' },
    { title: 'Tap the Garmin button', body: 'You find it in TreeMapper on every map that asks for a location.' },
    { title: 'Watch the live position', body: 'Your Garmin sends a new position every second, with how good the signal is.' },
    {
      title: 'Use this position',
      body: 'One tap puts the point on the map. Then walk to the next tree or corner. You do not touch the Garmin again.',
    },
  ],
  Extra: GarminGpsExtra,
  record: {
    title: 'What you can record',
    items: [
      { title: 'Single trees and interventions', body: 'The Garmin position becomes the point on the map.' },
      { title: 'Multiple trees and work areas', body: 'Each position becomes the next corner of the area.' },
      { title: 'Project sites', body: 'Each position becomes the next corner of the site boundary.' },
      { title: 'Monitoring plots', body: 'The position becomes the centre of the plot, or the place of one plant in it.' },
      { title: 'Signal quality', body: 'You see it before you use a position, so you can decide if the point is good.' },
      {
        title: 'Where the point came from',
        body: 'The device name and its signal stay on the record as private data. They never show in public.',
      },
    ],
  },
  tables: [
    {
      title: 'Which Garmin devices work?',
      intro: 'TreeMapper GPS is made for handheld devices first. The others cannot send data to a phone app, and an update cannot change that.',
      columns: ['', 'Works', 'Does not work'],
      rows: [
        ['GPSMAP', 'H1 and H1i Plus, 86s, 86sc, 86i, 86sci, 66s, 66i, 66sr, 66st', '67, 67i, 65, 65s'],
        ['Other models', 'eTrex Touch', 'Montana 7, Oregon 7xx, Rino 7xx'],
      ],
    },
    {
      title: 'If it does not connect',
      columns: ['TreeMapper says', 'What to do'],
      rows: [
        ['Install Garmin Connect first', 'Install Garmin Connect on the phone, sign in and pair your Garmin.'],
        ['No Garmin device is paired', 'Pair your Garmin in Garmin Connect, then tap “Try again”.'],
        ['Choose which Garmin to use (iPhone)', 'Tap “Choose device” and pick your Garmin in Garmin Connect.'],
        ['Paired but not connected', 'Bring the Garmin closer and check that Bluetooth is on.'],
        ['TreeMapper GPS is not installed', 'Tap “Open store” and install it on the Garmin.'],
        ['TreeMapper GPS did not start', 'Open it on the Garmin yourself, then tap “Try again”.'],
        ['Losing positions', 'Tap the message. The Garmin then sends a position every 2 seconds, and fewer get lost.'],
      ],
    },
  ],
  whenToUse: [
    'When your team has a Garmin that works with TreeMapper GPS.',
    'No Garmin? Use the phone GPS. For a careful point, stand at the tree and tap “Average”.',
  ],
  before: [
    'Check that your Garmin is on the list of devices that work.',
    'Install Garmin Connect on the phone and pair your Garmin there.',
    'Install TreeMapper GPS on the Garmin.',
    'Turn on Bluetooth and keep the phone close.',
  ],
  where: {
    app: 'Connect the Garmin and record points, areas, sites and plots.',
    dashboard: 'You cannot connect a Garmin here. You see the records once the app has sent them.',
  },
  why: {
    intro: 'Many field teams already carry a Garmin. Now it works together with TreeMapper.',
    points: [
      { title: 'The device your team knows', body: 'Keep working with the Garmin you already carry.' },
      { title: 'No numbers to copy', body: 'The position goes straight into the record.' },
      { title: 'Hands free', body: 'Open it once, put it down and work from the phone.' },
    ],
  },
  questions: [
    {
      q: 'Must I push a button on the Garmin for each tree?',
      a: 'No. The Garmin sends its position every second. You do the rest on the phone.',
    },
    {
      q: 'Does the Garmin keep the points?',
      a: 'No, it only sends positions. TreeMapper keeps the point when you tap “Use this position”.',
    },
    {
      q: 'What if the signal is weak?',
      a: 'The app shows the quality first. Move away from trees and buildings if you can. You can still use the position, and the button then says “Use anyway”.',
    },
    { q: 'I cannot see the Garmin button. Why?', a: 'Update TreeMapper. You need version 3.0.8 or later.' },
  ],
  related: ['single-trees', 'multiple-trees', 'project-sites'],
};
