import type { Feature } from '../types';
import { FormVisual } from '../visuals';

export const customForms: Feature = {
  slug: 'custom-forms',
  title: 'Custom forms',
  blurb: 'Ask the questions your project needs, and get the answers with every record.',
  linkLabel: 'See custom forms',
  Visual: FormVisual,
  lead: 'Every project asks different questions. Build your own form on the dashboard, and your team answers it in the app while they record.',
  what: {
    title: 'What are custom forms?',
    body: [
      'A custom form is a set of extra questions that you write yourself. For example soil type, weather, or who owns the land.',
      'You do not need a second survey tool. The form opens inside TreeMapper, and the answers stay with the tree or work they belong to.',
    ],
  },
  steps: [
    { title: 'Build the form', body: 'Add questions on the dashboard and group them in sections.' },
    { title: 'Choose where it shows', body: 'All sites or some, all types of work or only a few.' },
    { title: 'Publish', body: 'The form reaches your team’s phones the next time they are online.' },
    { title: 'Collect answers', body: 'The form appears before a record is saved, so it is not forgotten.' },
  ],
  record: {
    title: 'What you can ask',
    items: [
      { title: 'Text', body: 'Names, remarks, anything in words.' },
      { title: 'Number', body: 'With a unit, if you want one.' },
      { title: 'Date', body: 'Picked from a calendar.' },
      { title: 'One choice', body: 'As a dropdown or as buttons.' },
      { title: 'Several choices', body: 'As checkboxes.' },
      { title: 'Questions that depend on others', body: 'Show a question only when an earlier answer makes it useful.' },
    ],
  },
  whenToUse: [
    'When a funder or study asks for data TreeMapper does not collect by default.',
    'When every team should answer the same questions in the same way.',
    'When only one site or one type of work needs extra details.',
  ],
  before: [
    'Write down the questions first. Short forms get better answers.',
    'Mark only the questions you really need as required.',
    'Give each question its own name. Two with the same name overwrite each other.',
  ],
  where: {
    app: 'Your team fills in the form, also with no signal once it is on the phone.',
    dashboard: 'Build and publish forms, and see the answers on each record.',
  },
  why: {
    intro: 'Extra questions often end up in a notebook or another tool, far from the tree they are about.',
    points: [
      { title: 'One tool in the field', body: 'No switching between apps.' },
      { title: 'Answers in the right place', body: 'Each one is part of its record, with a place and a date.' },
      { title: 'Private when it should be', body: 'Answers are private by default. Only owners and admins see them.' },
    ],
  },
  questions: [
    { q: 'Does it work without signal?', a: 'Yes, once the phone has loaded the form while it was online.' },
    {
      q: 'Who can build forms?',
      a: 'Owners and admins, and anyone in the project they give the “Manage Forms” permission.',
    },
    {
      q: 'Can I export the answers?',
      a: 'Yes, together with your records, as Excel, CSV or JSON from the Data Explorer.',
    },
  ],
  related: ['interventions', 'data-explorer', 'dashboard'],
};
