import type { Feature } from '../types';
import { MonitoringPlotsExtra } from '../extras/MonitoringPlotsExtra';
import { PlotVisual } from '../visuals';

export const monitoringPlots: Feature = {
  slug: 'monitoring-plots',
  title: 'Monitoring plots',
  blurb: 'Measure the same trees in the same small area on every visit, and see how they grow over time.',
  linkLabel: 'See monitoring plots',
  Visual: PlotVisual,
  lead: 'Measure the same trees in the same small area on every visit, and see how they grow over time. A few square metres, measured well, tell you how the forest around them is doing.',
  what: {
    title: 'What is a monitoring plot?',
    body: [
      'A monitoring plot is a small area in your project. You mark it one time. On each visit you measure the same plants in it, so you see which ones are alive and how much they grew.',
      'Each plot is an intervention plot or a control plot. You leave a control plot unplanted and measure what grows there on its own. When you compare the two, you see what changed because of your work.',
    ],
  },
  steps: [
    {
      title: 'Create the plot',
      body: 'Choose intervention or control, then a circle or a rectangle, and enter its size. Mark the centre on the map.',
    },
    {
      title: 'Add the plants',
      body: 'For each plant, record the species, height, diameter and tag number, and if your team planted it or it grew by itself.',
    },
    {
      title: 'Come back and measure',
      body: 'On each visit, add new measurements to the same plants. If a plant is dead, mark that it is no longer alive.',
    },
    { title: 'See the change', body: 'On the dashboard, see how the plants in the plot change over time.' },
  ],
  Extra: MonitoringPlotsExtra,
  record: {
    title: 'What you can record',
    intro: 'The plot details stay the same. You record the plant measurements again on each visit.',
    items: [
      {
        title: 'Plot details',
        body: 'Name, type, shape, size, centre on the map and photos. They stay the same, so each visit measures the same area.',
      },
      {
        title: 'Each plant',
        body: 'Species, height, diameter and position. Planted trees and trees that grew by themselves are counted separately.',
      },
      { title: 'Tag number', body: 'Matches the record to a tag on the tree.' },
      { title: 'Alive or dead', body: 'On later visits, mark a plant that is no longer alive.' },
      {
        title: 'The full plot',
        body: 'Canopy cover, soil moisture, grass cover and a description show how the area changes, not only single plants.',
      },
      { title: 'Plot groups', body: 'Keep plots that belong together in one group, so they are easy to find.' },
    ],
  },
  tables: [
    {
      title: 'Monitoring plot or project site?',
      columns: ['', 'Monitoring plot', 'Project site'],
      rows: [
        ['What it is', 'A small sample area with many plants', 'The full area where work happens'],
        ['Measured again?', 'Yes, each plant in it', 'No, it is the boundary'],
        ['Compare with a control?', 'Yes, measure a control plot too', 'No'],
        ['Best for', 'Survival and growth across a site', 'Organising work and team access'],
      ],
    },
  ],
  whenToUse: [
    'To show survival and growth across a site.',
    'With a control plot, to show what your work changed.',
    'To follow one special tree, use Single trees instead.',
  ],
  before: [
    'Create your project. Adding the plot to a site is optional.',
    'Agree on the plot size: a radius of 10 m or more for a circle, a width of 4 m or more for a rectangle.',
    'Agree when to measure again. The same time every year works well.',
  ],
  where: {
    app: 'Create plots, add plants and measure them again, also with no signal. Only creating a plot group needs internet.',
    dashboard: 'See all plots and how each one changes. Create a plot on the web, and upload its plants from a spreadsheet.',
  },
  why: {
    intro: 'Funders and partners ask how many trees survived, not only how many you planted. Plots answer that with real measurements.',
    points: [
      { title: 'Survival and growth', body: 'See which trees lived and how much they grew, not just planting numbers.' },
      { title: 'Proof your work made the difference', body: 'A control plot shows what grows without you, so you can compare.' },
      { title: 'A record you can show', body: 'Every visit is saved with its date and place, and photos when you add them.' },
    ],
  },
  questions: [
    { q: 'Do I need a control plot?', a: 'No, but it helps. It shows what grows without your work, so you can compare.' },
    {
      q: 'How often should we measure again?',
      a: 'You decide. We suggest the same time every year. The app does not send reminders for plots, so put the date in your calendar.',
    },
    {
      q: 'Does it work without signal?',
      a: 'Yes, for most tasks. The app keeps plots, plants and measurements on the phone until you are online again. Creating a plot group needs internet.',
    },
  ],
  related: ['single-trees', 'project-sites', 'interventions'],
};
