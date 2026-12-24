import Image, { type StaticImageData } from 'next/image';
import fencing from '@/assets/intervention-fencing.jpg';
import maintenance from '@/assets/intervention-maintenance.jpg';
import planting from '@/assets/intervention-planting.jpg';
import { Section, SectionLead, SectionTitle } from '../../primitives';

interface Group {
  title: string;
  body: string;
  /** Names as the app lists them (`AllIntervention` in the mobile app). */
  types: string[];
  photo: StaticImageData;
  alt: string;
  /** What the photo shows and who took part, from the project's own caption on the platform. */
  credit: string;
}

const GROUPS: Group[] = [
  {
    title: 'Protect',
    body: 'Work that keeps trees standing: against fire, grazing and cutting.',
    types: ['Fire Patrol', 'Fire Suppression Team', 'Establish Fire Breaks', 'Fencing', 'Stop Tree Harvesting'],
    photo: fencing,
    alt: 'A person unrolls fence wire from a spool beside wooden posts in tall grass',
    credit: 'Fencing in Córdoba, Argentina. Acción Andina / FAB',
  },
  {
    title: 'Care',
    body: 'Look after young trees until they can grow without help.',
    types: ['Maintenance', 'Grass Suppression', 'Soil Improvement'],
    photo: maintenance,
    alt: 'A man clears plants from around a young tree by hand',
    credit: "Tree care, DR Congo. Itombwe Génération pour l'Humanité",
  },
  {
    title: 'Restore',
    body: 'Bring back native plants, and help the ones that came up by themselves.',
    types: [
      'Direct Seeding',
      'Enrichment Planting',
      'Assisting Seed Rain',
      'Liberating Regenerant',
      'Marking Regenerant',
      'Removal of Invasive Species',
    ],
    photo: planting,
    alt: 'People planting young trees between large rocks on a green hillside',
    credit: 'Community planting day, Burundi. Plant With Purpose',
  },
];

export function InterventionsExtra() {
  return (
    <Section className="bg-white">
      <SectionTitle className="mb-3.5">Which work can you record?</SectionTitle>
      <SectionLead className="mb-9 max-w-[680px]">
        15 types, in the words you see in the app. If nothing fits, choose “Other Intervention”. Planting single or
        multiple trees comes on top.
      </SectionLead>

      <div className="grid gap-10 md:grid-cols-3 md:gap-6">
        {GROUPS.map(({ title, body, types, photo, alt, credit }) => (
          <div key={title}>
            <figure className="mb-5">
              <div className="relative aspect-[3/2] overflow-hidden rounded-[12px]">
                <Image
                  src={photo}
                  alt={alt}
                  fill
                  sizes="(min-width: 768px) 374px, 100vw"
                  className="object-cover object-top"
                />
              </div>
              <figcaption className="pt-2 text-[13px] leading-[1.45] text-tm-body">{credit}</figcaption>
            </figure>
            <h3 className="mb-1.5 text-xl font-extrabold text-tm-ink">{title}</h3>
            <p className="mb-3 text-[15px] leading-[1.6] text-tm-body">{body}</p>
            <ul className="text-[15px] font-semibold text-tm-ink">
              {types.map(type => (
                <li key={type} className="border-t border-tm-line py-2">
                  {type}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Section>
  );
}
