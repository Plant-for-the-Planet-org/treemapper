import type { Feature } from '../types';
import { DevicesVisual } from '../visuals';

export const devices: Feature = {
  slug: 'devices',
  title: 'Device management',
  blurb: 'See the phones your team uses, and which ones still hold records that were not sent.',
  linkLabel: 'See device management',
  Visual: DevicesVisual,
  lead: 'See every phone your team uses with TreeMapper. Spot unsent records, old app versions and full storage before data gets lost.',
  what: {
    title: 'What is device management?',
    body: [
      'Field data lives on a phone until it is synced. If that phone is lost or full, the data can be lost too.',
      'Device management shows you the phones in your project and what is still waiting on them, so you can help in time.',
    ],
  },
  steps: [
    { title: 'Your team opens the app', body: 'Each phone is listed by itself. There is nothing to set up.' },
    { title: 'Open Devices', body: 'You find it in your project on the dashboard.' },
    { title: 'See who needs help', body: 'Look for unsent records, records to fix and old app versions.' },
    { title: 'Send a message', body: 'Write to one phone, some or all. For example: “Please sync when you are on Wi-Fi”.' },
  ],
  record: {
    title: 'What you can see',
    items: [
      { title: 'Phone', body: 'Owner, model, system version and app version.' },
      { title: 'Last contact', body: 'When it was last active and when it last synced.' },
      { title: 'Waiting records', body: 'Unsent records and photos, drafts and records that need a fix.' },
      { title: 'Storage and network', body: 'How full the phone is, and its kind of connection.' },
      { title: 'Recent errors', body: 'The newest problems the app had on that phone.' },
      { title: 'The full fleet', body: 'How many phones have the newest app, and which ones need attention.' },
    ],
  },
  tables: [
    {
      title: 'What it shows, and what it does not',
      columns: ['You can see', 'You cannot see'],
      rows: [
        ['If records are waiting on the phone', 'Where the phone is'],
        ['If the app is out of date', 'Calls, messages or other apps'],
        ['How full the storage is', 'Photos that were not taken in TreeMapper'],
      ],
    },
  ],
  whenToUse: [
    'At the end of a field day, to check that everything arrived.',
    'Before someone changes or returns a phone.',
    'Before a big planting, to check that all phones have the new app.',
  ],
  before: ['You need to be an owner or admin of the project.', 'Ask your team to allow notifications, so your messages arrive.'],
  where: {
    app: 'Sends its status when it is opened with internet. Shows your messages.',
    dashboard: 'See all phones used in the last 60 days, filter them and send messages.',
  },
  why: {
    intro: 'A day of field work can sit on one phone. It should not stay there.',
    points: [
      { title: 'No lost data', body: 'See unsent records before a phone breaks or is reset.' },
      { title: 'Fewer calls', body: 'Know the app version and last error before you ask.' },
      { title: 'One message for all', body: 'Remind the whole team to sync or update.' },
    ],
  },
  questions: [
    { q: 'Can I see where a phone is?', a: 'No. TreeMapper does not show the location of your team’s phones.' },
    {
      q: 'Is it live?',
      a: 'No. You see the state from the last time the app was open with internet.',
    },
    {
      q: 'Can I delete data on a lost phone?',
      a: 'No. You can remove the phone from your list, but you cannot lock or erase it from here.',
    },
  ],
  related: ['team', 'dashboard', 'patrol'],
};
