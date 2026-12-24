import type { Feature } from '../types';
import { DashboardExtra } from '../extras/DashboardExtra';
import { DashboardVisual } from '../visuals';

export const dashboard: Feature = {
  slug: 'dashboard',
  title: 'Web dashboard',
  blurb: 'See and manage everything your team records, in one browser tab.',
  linkLabel: 'See the dashboard',
  Visual: DashboardVisual,
  lead: 'The app is for the field. The dashboard is for everything after it: check the records, fix mistakes, manage the team and share the results.',
  what: {
    title: 'What is the web dashboard?',
    body: [
      'The dashboard is the web side of TreeMapper. Everything your team syncs from the app shows up here, on a map and in lists.',
      'It runs in any modern browser. There is nothing to install.',
    ],
  },
  steps: [
    { title: 'Sign in', body: 'Use the same account as in the app.' },
    { title: 'Open your project', body: 'The overview shows trees, species, restoration area and people, with a map.' },
    { title: 'Check the records', body: 'Open one to see its photos, species and history, and correct what is wrong.' },
    { title: 'Share the results', body: 'Export your data, or publish an Impact Page.' },
  ],
  Extra: DashboardExtra,
  record: {
    title: 'What you can do',
    items: [
      { title: 'Plan', body: 'Draw or upload sites, choose your species and invite your team.' },
      {
        title: 'Find records',
        body: 'Filter by type, site, date and more, or search for a record by its short ID.',
      },
      { title: 'Correct and complete', body: 'Edit species, dates and places after the sync.' },
      { title: 'Bulk upload', body: 'Bring in old records from an Excel or CSV file. You check them on screen first.' },
      { title: 'Approve', body: 'Switch on approvals, and new records wait for a check before they are published.' },
      { title: 'See who did what', body: 'The activity log keeps track of changes in your project.' },
    ],
  },
  tables: [
    {
      title: 'App or dashboard?',
      columns: ['', 'Mobile app', 'Web dashboard'],
      rows: [
        ['Made for', 'People in the field', 'People who manage the project'],
        ['Works offline', 'Yes', 'No'],
        ['Record trees and work', 'Yes', 'Yes, also many at once'],
        ['Edit synced records', 'No', 'Yes, owners and admins'],
        ['Reports and exports', 'No', 'Yes, owners and admins'],
      ],
    },
  ],
  whenToUse: [
    'To check what came in from the field.',
    'To bring in records you kept in spreadsheets.',
    'To prepare numbers for a report.',
  ],
  before: ['Create an account. It is free to start.', 'Create your project, or accept an invitation to one.'],
  where: {
    app: 'Collects the data in the field and sends it when you sync.',
    dashboard: 'Shows it, checks it and shares it. What you see depends on your role.',
  },
  why: {
    intro: 'Field data is only useful when someone can find it, trust it and use it.',
    points: [
      { title: 'One place for the project', body: 'No more photos in chats and numbers in five spreadsheets.' },
      { title: 'Data you can stand behind', body: 'Check and correct records before they reach a report.' },
      { title: 'Ready to share', body: 'Exports for analysts, an Impact Page for everyone else.' },
    ],
  },
  questions: [
    {
      q: 'Do I need the app as well?',
      a: 'For field work, yes. You can also add records on the web or upload them from a spreadsheet.',
    },
    {
      q: 'Can everyone in the team change records?',
      a: 'No. Contributors add records. Only owners and admins can edit or delete them.',
    },
    { q: 'What does it cost?', a: 'It is free to start, and stays free for non-profits and small teams.' },
  ],
  related: ['data-explorer', 'team', 'impact-page'],
};
