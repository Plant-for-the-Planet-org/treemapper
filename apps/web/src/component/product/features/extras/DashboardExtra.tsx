import Image from 'next/image';
import dashboardPhoto from '@/assets/product-dashboard.webp';
import { Section, SectionLead, SectionTitle } from '../../primitives';

export function DashboardExtra() {
  return (
    <Section className="bg-white">
      <SectionTitle className="mb-3.5">The first page you see</SectionTitle>
      <SectionLead className="mb-8 max-w-[640px]">
        The overview of an example project: the main numbers, the newest records and a map of where the work happened.
      </SectionLead>
      <div className="overflow-hidden rounded-[12px] border border-tm-rule">
        <Image
          src={dashboardPhoto}
          alt="The overview page of an example project: totals for trees, species, area and contributors, a list of interventions, and a satellite map with the site outline, two planted areas and single trees"
          sizes="(min-width: 1280px) 1168px, 100vw"
          className="h-auto w-full"
        />
      </div>
    </Section>
  );
}
