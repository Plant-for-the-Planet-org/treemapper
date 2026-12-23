'use client';

import Image from 'next/image';
import dashboard from '@/assets/product-dashboard.webp';
import { Section, SectionLead, SectionTitle, ctaPrimary } from './primitives';

export function DashboardPreview({ onOpenDashboard }: { onOpenDashboard: () => void }) {
  return (
    <Section id="dashboard" className="bg-tm-mist">
      <div className="mb-9 flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-end lg:gap-10">
        <div className="max-w-[660px]">
          <div className="mb-3.5 flex items-center gap-2.5">
            <span className="rounded-[5px] bg-tm-lime px-2 py-1 text-[10px] font-extrabold tracking-[.8px] text-[#2F3336]">
              NEW
            </span>
            <span className="text-[11px] font-extrabold tracking-[1.4px] uppercase text-tm-green">
              TreeMapper Dashboard
            </span>
          </div>
          <SectionTitle className="mb-3">What does the TreeMapper dashboard show you?</SectionTitle>
          <SectionLead>
            Every tree and intervention your team registered, in one browser tab. Filter by project, species,
            intervention type or date. Compare treated plots against baselines. Spot the sites that are struggling
            before the next planting season.
          </SectionLead>
        </div>
        <button type="button" onClick={onOpenDashboard} className={ctaPrimary()}>
          Open the Dashboard
        </button>
      </div>

      {/* On a phone the whole screen would be too small to read, so it shows the map side only. */}
      <div className="overflow-hidden rounded-[12px] border border-tm-rule bg-white shadow-[0_4px_16px_rgba(0,0,0,.1)]">
        <Image
          src={dashboard}
          alt="The overview page of an example project in the TreeMapper dashboard: totals for trees, species, area and contributors, a list of interventions, and a satellite map with the site outline, two planted areas and single trees."
          sizes="(min-width: 1280px) 1168px, (min-width: 640px) 100vw, 160vw"
          className="aspect-square w-full object-cover object-right sm:aspect-auto sm:h-auto"
        />
      </div>
    </Section>
  );
}
