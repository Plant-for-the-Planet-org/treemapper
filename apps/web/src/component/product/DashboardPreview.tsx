'use client';

import Link from 'next/link';
import { DashboardButton } from './DashboardButton';
import { DashboardIllustration } from './DashboardIllustration';
import { Section, SectionLead, SectionTitle, ctaPrimary, ctaSecondary } from './primitives';
import { featurePath } from './routes';

export function DashboardPreview({ onOpenDashboard }: { onOpenDashboard: () => void }) {
  return (
    <Section id="dashboard" className="bg-tm-mist">
      <div className="mb-9 flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-end lg:gap-10">
        <div className="max-w-[620px]">
          <SectionTitle className="mb-3">What does the dashboard show you?</SectionTitle>
          <SectionLead>
            Every tree and every piece of work your team recorded, in one browser tab. See what was planted and where,
            and which places need care before the next season.
          </SectionLead>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          <DashboardButton onClick={onOpenDashboard} label="Open the Dashboard" className={ctaPrimary()} />
          <Link href={featurePath('dashboard')} className={ctaSecondary()}>
            See how it works
          </Link>
        </div>
      </div>

      <DashboardIllustration />
    </Section>
  );
}
