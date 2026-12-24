import Image, { type StaticImageData } from 'next/image';
import moreThanATree from '@/assets/testimonial-more-than-a-tree.jpg';
import newGrowth from '@/assets/testimonial-new-growth.jpg';
import terre from '@/assets/testimonial-terre.jpg';
import { cn } from '@/lib/utils';
import { LoopCarousel } from './LoopCarousel';
import { Section, SectionTitle } from './primitives';

interface Testimonial {
  team: string;
  place: string;
  photo: StaticImageData;
  alt: string;
  /** Keeps the subject in frame when the photo is cropped to a tall strip. */
  photoClassName: string;
  /** The team's own words. `highlight` is the sentence set in bold. */
  before?: string;
  highlight: string;
  after: string;
}

const TESTIMONIALS: Testimonial[] = [
  {
    team: 'More than a Tree',
    place: 'Sumbawa, Indonesia',
    photo: moreThanATree,
    alt: 'Two men standing together at a planting site, one holding a young tree in a pot',
    photoClassName: 'object-[50%_28%]',
    before:
      'Working with our partner Yayasan Dunia Anak Alam in Sumbawa, Indonesia, we establish productive, biodiverse food forests and restore degraded lands threatened by corn monocultures, illegal logging, and gold mining.',
    highlight:
      'Plant-for-the-Planet’s TreeMapper app is the ideal tool for our field work, making it simple to record post-planting evidence and link trees directly to each farmer’s plot.',
    after:
      'As a small German NGO, a paid service would be out of reach: thanks to Plant-for-the-Planet, we have a reliable monitoring system and a well-structured dashboard that actively helps us steer our projects.',
  },
  {
    team: 'New Growth',
    place: 'Simthali, Nepal',
    photo: newGrowth,
    alt: 'A man showing a girl something on a phone, with trees behind them',
    photoClassName: 'object-[48%_50%]',
    before:
      'In the beginning we needed some time to understand TreeMapper, but once we got used to it, we had no problem using it on our mobile phones. Here in Nepal, we are planting trees in different locations, sometimes very difficult to reach because of the mountains.',
    highlight:
      'TreeMapper is very helpful for us to keep good records of where we plant our trees and how many we have planted.',
    after:
      'We are also using drone technology to keep an eye on our trees, for our records and verification. For us, planting trees is one part of the work. We also have to make sure they survive and grow well. TreeMapper is helping us very much with this work. Thank you for supporting us here in Nepal.',
  },
  {
    team: 'TERRE Policy Centre',
    place: 'Maharashtra, India',
    photo: terre,
    alt: 'A young tree tied to a stake at a planting site, with a drip irrigation line and more saplings behind it',
    photoClassName: 'object-[50%_6%]',
    highlight: 'Tree Mapper is an excellent application for mapping and documenting trees.',
    after:
      'It is very user-friendly, easy to navigate, and provides convenient access to tree data. The support team is enthusiastic, highly supportive, and always ready to help. They guide users patiently through every query and provide clear explanations to resolve issues effectively. Overall, Tree Mapper is a very useful tool for tree mapping and monitoring, and the combination of its user-friendly interface and excellent support team makes the experience even better.',
  },
];

/** One quote. The marks around it belong to the design: every text here is the team's own words. */
function Quote({ item }: { item: Testimonial }) {
  return (
    <figure className="flex w-full flex-col overflow-hidden rounded-[12px] bg-tm-canopy md:flex-row">
      <div className="relative aspect-[4/3] shrink-0 md:aspect-auto md:w-[34%]">
        <Image
          src={item.photo}
          alt={item.alt}
          fill
          // Taller than the strip is wide, so `cover` needs more than its width.
          sizes="(min-width: 768px) 640px, 100vw"
          className={cn('object-cover', item.photoClassName)}
        />
      </div>
      <div className="flex flex-1 flex-col p-6 md:p-8 lg:p-9">
        <blockquote className="mb-6 text-pretty text-base leading-[1.65] text-tm-ink lg:text-[17px]">
          “{item.before && `${item.before} `}
          <strong className="font-bold">{item.highlight}</strong> {item.after}”
        </blockquote>
        <figcaption className="mt-auto text-[15px] leading-[1.4] text-tm-body">
          <span className="block text-base font-extrabold text-tm-ink">{item.team}</span>
          {item.place}
        </figcaption>
      </div>
    </figure>
  );
}

export function Testimonials() {
  return (
    <Section className="bg-white">
      <SectionTitle className="mb-7">Trusted in the field, in their own words</SectionTitle>
      <LoopCarousel
        items={TESTIMONIALS}
        getKey={item => item.team}
        renderItem={item => <Quote item={item} />}
        label="What teams say about TreeMapper"
        itemClassName="w-[92%] lg:w-[80%]"
        // Long quotes, so they stay longer than the feature cards do.
        autoplayMs={12000}
      />
    </Section>
  );
}
