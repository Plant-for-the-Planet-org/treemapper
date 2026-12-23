'use client';

import { AtSign, Check, Link2, Mail, Minus } from 'lucide-react';
import { Section, SectionLead, SectionTitle } from '../primitives';
import { FeaturePage, InfoGrid } from './FeaturePage';

const ROLES = ['Owner', 'Admin', 'Contributor', 'Observer'] as const;

/** Mirrors the `@ProjectRoles(...)` rules on the server. Keep the two in step. */
const ACCESS: { action: string; roles: (typeof ROLES)[number][] }[] = [
  { action: 'See monitoring plots and their results', roles: ['Owner', 'Admin', 'Contributor', 'Observer'] },
  { action: 'Record trees, interventions and plots', roles: ['Owner', 'Admin', 'Contributor'] },
  { action: 'Edit or delete interventions', roles: ['Owner', 'Admin'] },
  { action: 'Add sites and choose who sees them', roles: ['Owner', 'Admin'] },
  { action: 'Invite people and change roles', roles: ['Owner', 'Admin'] },
  { action: 'Delete the project', roles: ['Owner'] },
];

const WAYS_TO_JOIN = [
  {
    icon: Mail,
    title: 'Invite by email',
    body: 'Enter an address, pick a role and add a short message if you like.',
  },
  {
    icon: Link2,
    title: 'Share a link',
    body: 'One link for a whole group. You can limit it to certain email domains, and delete it when you are done.',
  },
  {
    icon: AtSign,
    title: 'Join by email domain',
    body: 'Add your organisation’s domain. Once we approve it, new colleagues who sign up can join in one click.',
  },
];

export function TeamPage() {
  return (
    <FeaturePage
      slug="team"
      lead="Bring your whole field team into one project, with the right access for each person. Everyone records in the same place, on their own phone."
    >
      <Section className="bg-white">
        <SectionTitle className="mb-8">Three ways to add people</SectionTitle>
        <InfoGrid items={WAYS_TO_JOIN} />
      </Section>

      <Section className="bg-tm-mist">
        <SectionTitle className="mb-3.5">A role for each person</SectionTitle>
        <SectionLead className="mb-8 max-w-[640px]">
          You choose the role when you invite someone by email. People who join by link or domain start as contributors.
          You can change a role at any time.
        </SectionLead>
        {/* Four role columns do not fit on a phone, so name the roles under each action instead. */}
        <dl className="overflow-hidden rounded-[12px] border border-tm-rule bg-white sm:hidden">
          {ACCESS.map(({ action, roles }) => (
            <div key={action} className="border-t border-tm-line px-5 py-3.5 first:border-t-0">
              <dt className="text-[15px] font-extrabold text-tm-ink">{action}</dt>
              <dd className="text-sm leading-[1.6] text-tm-body">{roles.join(', ')}</dd>
            </div>
          ))}
        </dl>
        <div className="hidden overflow-hidden rounded-[12px] border border-tm-rule bg-white sm:block">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr>
                <th scope="col" className="px-5 py-4 font-extrabold text-tm-ink">
                  Can they
                </th>
                {ROLES.map(role => (
                  <th key={role} scope="col" className="w-[96px] px-2 py-4 text-center lg:w-[120px] font-extrabold text-tm-ink">
                    {role}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ACCESS.map(({ action, roles }) => (
                <tr key={action} className="border-t border-tm-line">
                  <th scope="row" className="px-5 py-3.5 font-semibold text-tm-body">
                    {action}
                  </th>
                  {ROLES.map(role => (
                    <td key={role} className="px-2 py-3.5">
                      {roles.includes(role) ? (
                        <Check aria-label="Yes" className="mx-auto size-5 text-tm-green" strokeWidth={2.6} />
                      ) : (
                        <Minus aria-label="No" className="mx-auto size-4 text-tm-muted" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section className="bg-white" innerClassName="grid gap-10 md:grid-cols-2 md:gap-14">
        <div>
          <SectionTitle className="mb-3.5">Limit who sees which site</SectionTitle>
          <SectionLead>
            New members see every site in the project. If a contributor only works on some of them, take the others away
            on the Sites page. The change counts on their phone and on the dashboard.
          </SectionLead>
        </div>
        <div>
          <SectionTitle className="mb-3.5">Check records before they count</SectionTitle>
          <SectionLead>
            Turn on the approval board, and new interventions wait for an admin. They can approve one, reject it or ask
            for changes. You choose if this covers the app, the dashboard, bulk uploads and new sites.
          </SectionLead>
        </div>
      </Section>
    </FeaturePage>
  );
}
