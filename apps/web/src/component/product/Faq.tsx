'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Section, SectionLead, SectionTitle, ctaPrimarySm } from './primitives';

const DOCS_FAQ = 'https://docs.treemapper.app/en/docs/faq';
const DOCS_SUPPORT = 'https://docs.treemapper.app/en/docs/contact-support';

/**
 * Based on the FAQ in the docs, shortened, plus the questions this page already
 * had. Some answers differ from the docs on purpose, because they follow what
 * the app does today: sync starts with a tap, exports are Excel, CSV and JSON,
 * and no reminder is promised.
 */
const GROUPS = [
  {
    title: 'Getting started',
    faqs: [
      {
        q: 'What is TreeMapper?',
        a: 'A tool to record and follow tree planting and forest restoration. Field teams collect data in the mobile app. The web dashboard is where you manage projects, see the results and share them.',
      },
      {
        q: 'Is TreeMapper free?',
        a: 'TreeMapper is free to start for anyone, with no card and no trial period, and it stays free for non-profits, small teams, classrooms and every organisation running its restoration work through the Forest Cloud. Large for-profit users take a commercial licence, which funds the development that keeps it free for everyone else. The code itself is open source.',
      },
      {
        q: 'What devices are supported?',
        a: 'The mobile app works on iPhone, iPad and Android devices. The dashboard works in any modern browser, such as Chrome, Firefox, Safari or Edge.',
      },
      {
        q: 'What can you register besides trees?',
        a: 'Many kinds of field work: fire patrol, firebreaks, fencing, direct seeding, enrichment planting, grass suppression, invasive species removal, soil improvement, liberating regenerants and general maintenance. Protection and care are documented alongside planting.',
      },
    ],
  },
  {
    title: 'Mobile app',
    faqs: [
      {
        q: 'Does TreeMapper work offline?',
        a: 'Yes. You can register trees, take measurements and take photos with no signal. Everything is stored on your phone until you are back online and sync it. You can also download map areas before you go.',
      },
      {
        q: 'How accurate is the GPS?',
        a: 'It depends on your phone and the place. The app shows the GPS accuracy, so you know how good each point is. For the best result, stand where you can see the sky and wait until it shows less than 10 metres.',
      },
      {
        q: 'How many interventions can I create offline?',
        a: 'There is no practical limit, and hundreds are fine. Only the storage on your phone counts, and photos take up most of it.',
      },
      {
        q: 'What happens if I delete the app?',
        a: 'Everything you have synced is safe on the server. Anything not yet synced is only on your phone and will be lost, so always sync before you delete the app or change phones.',
      },
    ],
  },
  {
    title: 'Data and sync',
    faqs: [
      {
        q: 'How do I sync my data?',
        a: 'When you are online, tap the sync button in the app. It shows how many records are still waiting, and each intervention shows whether it has been uploaded.',
      },
      {
        q: 'Can I edit an intervention after syncing?',
        a: 'Yes, in the web dashboard. You can correct details such as the species, the dates and the location.',
      },
      {
        q: 'How do I export my data?',
        a: 'The Data Explorer in the dashboard exports your data as Excel, CSV or JSON. You can also save a single intervention as GeoJSON, ready for QGIS or ArcGIS.',
      },
      {
        q: 'Who owns the data collected in TreeMapper?',
        a: 'You do. Your records stay yours, and you can export them at any time or pull them through the public API. You decide what is published on your Impact Page and what stays private to your team.',
      },
    ],
  },
  {
    title: 'Projects and sites',
    faqs: [
      {
        q: 'What is the difference between a project and a site?',
        a: 'A project holds everything: your team, your activities and your results. A site is one area of land inside that project. One project can have many sites.',
      },
      {
        q: 'How do I create a site boundary?',
        a: 'There are three ways: draw it on the map in the dashboard, upload a GeoJSON or KML file, or walk around the site with the mobile app and mark the corners. The area is worked out for you.',
      },
    ],
  },
  {
    title: 'Team',
    faqs: [
      {
        q: 'How many people can I invite to a project?',
        a: 'As many as you need: your field team, contractors, volunteers or a whole school class. Each person gets a role that controls what they can do.',
      },
      {
        q: 'What are the user roles?',
        a: 'There are four. Owners control everything, including deleting the project. Admins manage the team, sites and settings. Contributors add field data. Observers can only view.',
      },
      {
        q: 'How do I invite team members?',
        a: 'Open the Team page in the dashboard, click Invite, enter an email address and choose a role. They get an email with a link to join.',
      },
    ],
  },
  {
    title: 'Species',
    faqs: [
      {
        q: 'How many species are available?',
        a: 'More than 60,000. The list is saved on your phone, so you can search it offline. If a species is missing, you can ask us to add it.',
      },
      {
        q: 'What if I cannot identify a species in the field?',
        a: 'Record it as unknown and carry on. Once you know what it is, set the right species in the dashboard.',
      },
    ],
  },
  {
    title: 'Monitoring',
    faqs: [
      {
        q: 'How do I track tree growth over time?',
        a: 'Open a tree in the app, measure it again and add a new photo. Each measurement is kept, so you can see how the tree has grown.',
      },
      {
        q: 'What are monitoring plots?',
        a: 'Small round or rectangular areas that you measure again and again. Some sit in restored land, others are control plots to compare with. They show how the whole area is doing over time.',
      },
      {
        q: 'Can TreeMapper track tree survival rate?',
        a: 'Yes. Set up permanent monitoring plots, remeasure them on a schedule, and TreeMapper calculates survival and growth for you. Paired baseline plots let you show results against a no-intervention comparison rather than a bare planting number.',
      },
    ],
  },
];

export function Faq() {
  const [active, setActive] = useState(0);

  return (
    <Section id="faq" className="border-t border-tm-line bg-white">
      {/* The nav's "Support" link lands here, so the contact button is at the top. */}
      <div className="mb-9 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
        <div className="max-w-[660px]">
          <SectionTitle className="mb-3.5">Frequently asked questions about TreeMapper</SectionTitle>
          <SectionLead>
            The questions restoration teams, funders and teachers ask us most often, answered directly.
          </SectionLead>
        </div>
        <div className="shrink-0">
          <p className="mb-3 text-sm font-bold text-tm-body">Still have a question?</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <a href={DOCS_SUPPORT} target="_blank" rel="noopener noreferrer" className={ctaPrimarySm()}>
              Contact support
            </a>
            <a
              href={DOCS_FAQ}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-extrabold text-tm-green hover:underline"
            >
              Read the FAQ in the docs
            </a>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-12">
        <div className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
          {GROUPS.map((group, i) => (
            <button
              key={group.title}
              type="button"
              aria-pressed={i === active}
              onClick={() => setActive(i)}
              className={cn(
                'rounded-[10px] border px-4 py-2.5 text-left text-sm font-extrabold transition-colors lg:border-transparent',
                i === active
                  ? 'border-tm-edge bg-tm-edge text-tm-green'
                  : 'border-tm-rule text-tm-body hover:bg-tm-cream hover:text-tm-ink',
              )}
            >
              {group.title}
            </button>
          ))}
        </div>

        <div>
          {/* Every group stays in the page, so search engines see all the answers. */}
          {GROUPS.map((group, i) => (
            <div key={group.title} hidden={i !== active}>
              <h3 className="sr-only">{group.title}</h3>
              <div className="overflow-hidden rounded-[12px] border border-tm-rule">
                {group.faqs.map((faq, j) => (
                  <details
                    key={faq.q}
                    // One shared name per group: opening an answer closes the last one.
                    name={`faq-${i}`}
                    open={j === 0}
                    className="group border-b border-tm-line last:border-b-0"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-tm-cream [&::-webkit-details-marker]:hidden">
                      <h4 className="text-[15px] font-extrabold text-tm-ink">{faq.q}</h4>
                      <ChevronDown className="size-[18px] shrink-0 text-tm-green transition-transform group-open:rotate-180" />
                    </summary>
                    <p className="max-w-[680px] px-5 pb-5 text-sm leading-[1.7] text-tm-body">{faq.a}</p>
                  </details>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
