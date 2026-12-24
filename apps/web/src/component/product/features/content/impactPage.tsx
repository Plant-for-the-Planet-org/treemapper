import type { Feature } from '../types';
import { ImpactPageVisual } from '../visuals';

export const impactPage: Feature = {
  slug: 'impact-page',
  title: 'Impact Page',
  blurb: 'Turn your records into a public page for funders, partners and neighbours.',
  linkLabel: 'See the Impact Page',
  Visual: ImpactPageVisual,
  lead: 'Turn your field records into a page anyone can open. The numbers, map and photos come from your project, so you never build the same report twice.',
  what: {
    title: 'What is an Impact Page?',
    body: [
      'An Impact Page is a public web page about your project. It shows your totals, sites, species, photos and progress, taken from the records your team made.',
      'It is off until you switch it on, and you can switch it off again at any time.',
    ],
  },
  steps: [
    { title: 'Choose a look', body: 'Pick one of four themes: Report, Story, Full or Academy.' },
    { title: 'Arrange the page', body: 'Drag blocks into the order you like, and add your own text and pictures.' },
    { title: 'Publish', body: 'TreeMapper lists what will be public before you confirm.' },
    { title: 'Share', body: 'Send the link, or put parts of the page on your own website.' },
  ],
  record: {
    title: 'What you can show',
    items: [
      { title: 'Numbers', body: 'Trees, species, area and more, from your published records.' },
      { title: 'Map', body: 'The outlines of your sites.' },
      { title: 'Photos', body: 'Choose the best ones from the field, or upload your own.' },
      { title: 'Progress', body: 'Survival, a timeline and the kinds of work you did.' },
      { title: 'Your own words', body: 'Text, video, questions and answers, and partner logos.' },
      { title: 'Widgets', body: 'Copy a short code to show blocks of the page on your website.' },
    ],
  },
  tables: [
    {
      title: 'What is public, and what is not',
      columns: ['Public when you publish', 'Never public'],
      rows: [
        ['Totals and progress', 'The exact position of single trees'],
        ['Outlines of your sites', 'Private records'],
        ['Species and field photos', 'Records that wait for approval or were rejected'],
        ['Initials of contributors, or names if you allow it', 'Names of people with a private profile'],
      ],
    },
  ],
  whenToUse: [
    'To answer a funder who asks how the project is going.',
    'To give donors and neighbours a page they can follow.',
    'To show live numbers on your own website.',
  ],
  before: [
    'Sync your field records first.',
    'Choose a good cover photo.',
    'Ask your team before you show their names.',
  ],
  where: {
    app: 'Collects the trees, work and photos the page is made of.',
    dashboard: 'Owners and admins design, preview and publish the page in the project settings.',
  },
  why: {
    intro: 'A PDF report is old the day you send it. This page follows your project.',
    points: [
      { title: 'Always up to date', body: 'New records show up without extra work.' },
      { title: 'Easy to check', body: 'Visitors can download the site outlines and the data behind the page.' },
      { title: 'Safe by design', body: 'Exact tree positions are never published.' },
    ],
  },
  questions: [
    { q: 'Do visitors need an account?', a: 'No. Anyone with the link can open the page.' },
    { q: 'Can people find it on Google?', a: 'Yes, once it is published. Search engines can list it.' },
    {
      q: 'What happens if I switch it off?',
      a: 'The page is no longer available, and widgets on other websites stop showing your data.',
    },
  ],
  related: ['dashboard', 'data-explorer', 'multiple-trees'],
};
