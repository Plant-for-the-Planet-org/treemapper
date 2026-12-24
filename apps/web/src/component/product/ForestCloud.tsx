import Image, { type StaticImageData } from 'next/image';
import fireAlertIcon from '@/assets/forestcloud/firealert.svg';
import platformIcon from '@/assets/forestcloud/platform.svg';
import seedManagerIcon from '@/assets/forestcloud/seedmanager.svg';
import tracerIcon from '@/assets/forestcloud/tracer.svg';
import treeGameIcon from '@/assets/forestcloud/treegame.svg';
import treeMapperIcon from '@/assets/forestcloud/treemapper.png';
import { cn } from '@/lib/utils';
import { LoopCarousel } from './LoopCarousel';
import { Section, SectionLead, SectionTitle } from './primitives';

interface App {
  name: string;
  blurb: string;
  icon: StaticImageData;
  /** The app's own colour, as on plant-for-the-planet.org. */
  color: string;
  /** Small label at the foot of the card. */
  tag?: string;
  /** Missing while the app has no page yet. */
  href?: string;
}

/**
 * The cards from plant-for-the-planet.org/restoration-organizations, with the
 * same names, colours and links.
 */
const APPS: App[] = [
  {
    name: 'FireAlert',
    blurb: 'to rapidly stop forest fires',
    icon: fireAlertIcon,
    color: '#eb5757',
    href: 'https://www.plant-for-the-planet.org/firealert/',
  },
  {
    name: 'SeedManager',
    blurb: 'for biodiverse ecosystems',
    icon: seedManagerIcon,
    color: '#f2994a',
    tag: 'Coming soon',
  },
  {
    name: 'Tracer',
    // The hyphen does not break the line.
    blurb: 'for deforestation\u2011free agriculture',
    icon: tracerIcon,
    color: '#007a49',
    tag: 'tracer.eco',
    href: 'https://www.plant-for-the-planet.org/tracer/',
  },
  {
    name: 'TreeMapper',
    blurb: 'to monitor forest restoration',
    icon: treeMapperIcon,
    // Follows the new icon. The website still shows the old light green one.
    color: '#007a49',
    href: 'https://www.plant-for-the-planet.org/treemapper/',
  },
  {
    name: 'TreeGame',
    blurb: 'discover the world’s forests',
    icon: treeGameIcon,
    color: '#68b030',
    href: 'https://treegame.io/',
  },
  {
    name: 'Restoration Platform',
    blurb: 'donate to 300+ restoration projects worldwide',
    icon: platformIcon,
    color: '#007a49',
    href: 'https://web.plant-for-the-planet.org/',
  },
];

const card =
  'relative flex w-full flex-col items-center overflow-hidden rounded-[20px] bg-white px-5 pt-5 pb-10 text-center';

function CardBody({ app: { name, blurb, icon, color, tag } }: { app: App }) {
  return (
    <>
      <h3 style={{ color }} className="text-xl leading-[1.2] font-extrabold">
        {name}
      </h3>
      <p className="mt-1 mb-4 text-[15px] leading-[1.4] text-pretty text-tm-ink">{blurb}</p>
      <Image
        src={icon}
        alt=""
        width={72}
        height={72}
        className="mt-auto size-[72px] rounded-[24%] shadow-[0_5px_12px_rgba(0,0,0,.18)] transition-transform group-hover:-translate-y-0.5"
      />
      {tag && (
        <span
          style={{ backgroundColor: `${color}1f` }}
          className="absolute bottom-0 rounded-t-[10px] px-3.5 py-1 text-[13px] font-bold text-tm-ink"
        >
          {tag}
        </span>
      )}
    </>
  );
}

function AppCard({ app, tabIndex }: { app: App; tabIndex: 0 | -1 }) {
  if (!app.href) {
    return (
      <div className={card}>
        <CardBody app={app} />
      </div>
    );
  }
  return (
    <a
      href={app.href}
      target="_blank"
      rel="noopener noreferrer"
      tabIndex={tabIndex}
      // Drawn inside the card, because the slider cuts off what sticks out.
      className={cn(
        card,
        'group inset-ring-tm-rule transition-shadow hover:inset-ring-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tm-green',
      )}
    >
      <CardBody app={app} />
    </a>
  );
}

/** One row of cards that moves by itself, so the section stays low. */
export function ForestCloud() {
  return (
    <Section className="bg-tm-mist py-12 md:py-14">
      <LoopCarousel
        items={APPS}
        getKey={app => app.name}
        renderItem={(app, tabIndex) => <AppCard app={app} tabIndex={tabIndex} />}
        label="ForestCloud apps"
        motion="glide"
        itemClassName="w-[250px] sm:w-[270px]"
        header={
          <div className="max-w-[640px]">
            <SectionTitle className="mb-3">TreeMapper is part of ForestCloud</SectionTitle>
            <SectionLead>
              Free software by Plant-for-the-Planet for funding, managing and monitoring restoration and conservation
              projects worldwide.
            </SectionLead>
          </div>
        }
      />
    </Section>
  );
}
