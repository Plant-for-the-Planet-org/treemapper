import type { Feature } from '../types';
import { TeamExtra } from '../extras/TeamExtra';
import { TeamVisual } from '../visuals';

export const team: Feature = {
  slug: 'team',
  title: 'Team',
  blurb: 'Bring your whole field team into one project, with the right access for each person.',
  linkLabel: 'See team features',
  Visual: TeamVisual,
  lead: 'Bring your whole field team into one project, with the right access for each person. Everyone records in the same place, on their own phone.',
  what: {
    title: 'What is Team?',
    body: [
      'Team is where you add people to your project and set what each person can do. You can invite one person by email, or send one link to your whole field team.',
      'After that you can follow the work: who recorded what, which phones still hold unsent records, and what changed.',
    ],
  },
  steps: [
    { title: 'Open Team', body: 'Open your project on the dashboard and select “Team”.' },
    { title: 'Invite people', body: 'Use “Invite User” for one person, or “Bulk Invite” for a link you can share.' },
    { title: 'They join', body: 'Each person signs in and accepts the invitation, on the web or in the app.' },
    { title: 'Set site access', body: 'Everyone sees every site at first. Open a site to choose who can work on it.' },
  ],
  Extra: TeamExtra,
  record: {
    title: 'What you can manage',
    items: [
      { title: 'Member list', body: 'Role, trees, sites and status of each person. Search it, filter by role or export it.' },
      { title: 'Open invitations', body: 'See who has not answered yet, and cancel an invitation sent by mistake.' },
      {
        title: 'Approvals',
        body: 'Check records before they are published. You can approve, reject with a reason, or leave a comment.',
      },
      { title: 'Recorded by', body: 'Filter the interventions list by the person who recorded them.' },
      { title: 'Activity log', body: 'See who did what and when. Filter it, or export it as a CSV file.' },
      { title: 'Leaderboard', body: '“Forest champions” shows who recorded the most trees in your project.' },
    ],
  },
  tables: [
    {
      title: 'Three ways to add your team',
      columns: ['', 'Email', 'Link', 'Email domain'],
      rows: [
        [
          'How',
          'Type one address, choose a role and add a message if you like',
          'Make a link and send it to your team',
          'Add your organisation’s domain, for example school.org',
        ],
        ['Role', 'Admin, Contributor or Observer', 'Contributor', 'Contributor'],
        ['Works for', '7 days', '90 days, up to 100 people', 'As long as the domain is approved'],
        ['Best for', 'One person with a special role', 'A whole field team at once', 'Everyone with a work or school address'],
      ],
    },
  ],
  whenToUse: [
    'A link, when a whole field team joins at once.',
    'An email, when someone needs to be an Admin or Observer.',
    'Site access, when partners work in different areas.',
    'Approvals, when someone must check records first.',
  ],
  before: [
    'Create your project. Only owners and admins can invite people.',
    'For an email invitation, the person must sign in with the address you invited.',
    'We approve each email domain first. Public ones, such as Gmail and Outlook, are not possible.',
  ],
  where: {
    app: 'Accept an invitation, switch between your projects and record in the field.',
    dashboard: 'Invite people, change roles, set site access, approve records and see the activity log.',
  },
  why: {
    intro: 'Restoration is team work. One project lead can bring in everyone, and all records land in the same project.',
    points: [
      { title: 'One link for the full team', body: 'No need to type each email address.' },
      { title: 'The right access', body: 'Field workers record, and partners work only on their own sites.' },
      { title: 'You stay in control', body: 'See who joined, who recorded what and what changed.' },
    ],
  },
  questions: [
    {
      q: 'Can I limit who uses the link?',
      a: 'Yes. Add one or more email domains, for example company.com. Then only people with that address can join.',
    },
    { q: 'Can a partner see only one site?', a: 'Yes. Give the person access to only that site.' },
    {
      q: 'Can I send an invitation again?',
      a: 'Not while the first one is open. Cancel it, then send a new one.',
    },
    {
      q: 'I accepted, but I cannot see the project in the app. Why?',
      a: 'Open your project list in the app and select the new project. The app only opens it by itself if you have no other project.',
    },
  ],
  related: ['devices', 'project-sites', 'dashboard'],
};
