import Image, { type StaticImageData } from 'next/image';
import fencing from '@/assets/intervention-fencing.jpg';
import maintenance from '@/assets/intervention-maintenance.jpg';
import planting from '@/assets/intervention-planting.jpg';
import { Eyebrow, Pill, Section, SectionLead, SectionTitle, ctaPrimary } from './primitives';

interface Group {
  title: string;
  body: string;
  types: string[];
  photo: StaticImageData;
  alt: string;
  /** What the photo shows and who took part, from the project's own caption on the platform. */
  credit: string;
}

const GROUPS: Group[] = [
  {
    title: 'Planting and seeding',
    body: 'Record one tree, a whole planted area, or the seed and soil work that comes before it.',
    types: [
      'Single Tree Plantation',
      'Multi Tree Plantation',
      'Direct Seeding',
      'Enrichment Planting',
      'Seed Rain',
      'Soil Improvement',
    ],
    photo: planting,
    alt: 'People planting young trees between large rocks on a green hillside',
    credit: 'Community planting day, Burundi. Plant With Purpose',
  },
  {
    title: 'Protection',
    body: 'Show the work that keeps trees standing: against fire, grazing, cutting and invasive plants.',
    types: [
      'Fire Patrol',
      'Fire Suppression',
      'Firebreaks',
      'Fencing',
      'Stop Tree Harvesting',
      'Removal of Invasive Species',
    ],
    photo: fencing,
    alt: 'A person unrolls fence wire from a spool beside wooden posts in tall grass',
    credit: 'Fencing in Córdoba, Argentina. Acción Andina / FAB',
  },
  {
    title: 'Regeneration and management',
    body: 'Help trees that came up by themselves, and care for the ones you planted.',
    types: ['Marking Regenerant', 'Liberating Regenerant', 'Grass Suppression', 'Maintenance', 'Other'],
    photo: maintenance,
    alt: 'A man clears plants from around a young tree by hand',
    credit: "Tree care, DR Congo. Itombwe Génération pour l'Humanité",
  },
];

const DOCS = 'https://docs.treemapper.app/en';

export function Interventions() {
  return (
    <Section id="interventions" className="bg-white">
      <div className="mb-8 flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-end lg:gap-10">
        <div className="max-w-[720px]">
          <Eyebrow>Interventions</Eyebrow>
          <SectionTitle className="mb-3.5">What is an intervention, and which ones can you record?</SectionTitle>
          <SectionLead>
            Planting is one intervention among many. Patrolling for fire, cutting a firebreak, releasing a regenerant
            from grass, fencing out livestock, improving soil: this is most of the work, and most of the cost.
            TreeMapper gives every type its own geometry, fields and colour, so the full history of a site is visible
            instead of just the days you planted.
          </SectionLead>
        </div>
        <a href={DOCS} target="_blank" rel="noopener noreferrer" className={ctaPrimary()}>
          See all intervention types
        </a>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {GROUPS.map(({ title, body, types, photo, alt, credit }) => (
          <div
            key={title}
            className="flex flex-col overflow-hidden rounded-[12px] border border-tm-rule bg-white sm:flex-row lg:flex-col"
          >
            <figure className="flex flex-col sm:w-[42%] sm:shrink-0 lg:w-auto">
              <div className="relative aspect-[3/2] sm:aspect-auto sm:flex-1 lg:aspect-[3/2] lg:flex-none">
                <Image
                  src={photo}
                  alt={alt}
                  fill
                  sizes="(min-width: 1024px) 374px, (min-width: 640px) 42vw, 100vw"
                  className="object-cover object-top"
                />
              </div>
              <figcaption className="px-5 pt-2.5 text-[11px] leading-[1.45] text-tm-muted sm:pb-2.5 lg:pb-0">{credit}</figcaption>
            </figure>
            <div className="p-5 lg:pt-4">
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <h3 className="text-base font-extrabold text-tm-ink">{title}</h3>
                <span className="text-xs font-extrabold whitespace-nowrap text-tm-muted">{types.length} types</span>
              </div>
              <p className="mb-4 text-[13px] leading-[1.6] text-tm-body">{body}</p>
              <ul className="flex flex-wrap gap-2">
                {types.map(type => (
                  <li key={type} className="flex">
                    <Pill className="px-3 py-1.5 font-bold">{type}</Pill>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
