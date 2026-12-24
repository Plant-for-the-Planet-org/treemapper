'use client';

import Image, { type StaticImageData } from 'next/image';
import { Binoculars, Wallet, type LucideIcon } from 'lucide-react';
import canopyIcon from '@/assets/forestcloud/canopy.svg';
import fireAlertIcon from '@/assets/forestcloud/firealert.svg';
import platformIcon from '@/assets/forestcloud/platform.svg';
import tracerIcon from '@/assets/forestcloud/tracer.svg';
import treeGameIcon from '@/assets/forestcloud/treegame.svg';
import treeMapperIcon from '@/assets/forestcloud/treemapper.png';
import planetLogo from '@/assets/pftp-logo.svg';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { productFont } from './font';

/** Dot centres of the app switcher grid, straight from the design. */
const SWITCHER_DOTS = [5, 12, 19];

/**
 * App switcher mark: a 3x3 grid of dots. Lucide's `Grid3x3` is a ruled grid,
 * a different glyph, so the design's own circles are drawn here instead.
 */
function AppSwitcherIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      {SWITCHER_DOTS.flatMap(cy =>
        SWITCHER_DOTS.map(cx => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2" />),
      )}
    </svg>
  );
}

interface App {
  id: string;
  name: string;
  url: string;
  /** The app's own icon. It brings its own background, so it fills the tile. */
  icon?: StaticImageData;
  /** Pages without an icon of their own show a small logo or symbol in a grey tile. */
  logo?: StaticImageData;
  Symbol?: LucideIcon;
  /** Only useful once signed in. A visitor would land on the home page instead. */
  signedInOnly?: boolean;
}

/**
 * Same apps, order and look as the ForestCloud launcher in Canopy, so people
 * find the same menu in both. Pinning favourites is left out: it needs an
 * account, and most visitors here do not have one yet.
 */
const GROUPS: { label: string; apps: App[] }[] = [
  {
    label: 'Apps',
    apps: [
      {
        id: 'accounts',
        name: 'Account',
        url: 'https://accounts.plant-for-the-planet.org',
        logo: planetLogo,
        signedInOnly: true,
      },
      { id: 'projects', name: 'Projects', url: 'https://web.plant-for-the-planet.org', icon: platformIcon },
      { id: 'canopy', name: 'Canopy', url: 'https://canopy.pp.eco', icon: canopyIcon },
      {
        id: 'planetcash',
        name: 'PlanetCash',
        url: 'https://web.plant-for-the-planet.org/en/profile/planetcash',
        Symbol: Wallet,
        signedInOnly: true,
      },
      { id: 'treemapper', name: 'TreeMapper', url: 'https://dash.treemapper.app', icon: treeMapperIcon },
      {
        id: 'firealert',
        name: 'FireAlert',
        url: 'https://www.plant-for-the-planet.org/firealert/',
        icon: fireAlertIcon,
      },
    ],
  },
  {
    label: 'More from ForestCloud',
    apps: [
      { id: 'treegame', name: 'Tree Game', url: 'https://treegame.io', icon: treeGameIcon },
      { id: 'tracer', name: 'EUDR Tracer', url: 'https://farm.tracer.eco', icon: tracerIcon },
      { id: 'tfff-watch', name: 'TFFF Watch', url: 'https://tfffwatch.org', Symbol: Binoculars },
      {
        id: 'shopify-app',
        name: 'Shopify App',
        url: 'https://www.plant-for-the-planet.org/shopify-app/',
        logo: planetLogo,
      },
      {
        id: 'restoration-standards',
        name: 'Restoration Standards',
        url: 'https://www.plant-for-the-planet.org/standards/',
        logo: planetLogo,
      },
    ],
  },
];

const CURRENT_APP = 'treemapper';

/** Same tags as Canopy's launcher, so the two can be compared. */
function withUtm({ id, url }: App) {
  const tagged = new URL(url);
  tagged.searchParams.set('utm_source', 'treemapper');
  tagged.searchParams.set('utm_medium', 'app_switcher');
  tagged.searchParams.set('utm_campaign', 'forestcloud');
  tagged.searchParams.set('utm_content', id);
  return tagged.toString();
}

function Tile({ app }: { app: App }) {
  const { name, icon, logo, Symbol } = app;
  const current = app.id === CURRENT_APP;

  const body = (
    <>
      <span
        className={cn(
          'flex size-11 items-center justify-center overflow-hidden rounded-[12px]',
          !icon && 'bg-[#F3F4F4] transition-colors group-hover:bg-white',
        )}
      >
        {icon && <Image src={icon} alt="" width={44} height={44} className="size-full object-cover" />}
        {logo && <Image src={logo} alt="" width={24} height={24} className="size-6 object-contain" />}
        {Symbol && <Symbol className="size-5 text-tm-green" />}
      </span>
      <span className="line-clamp-2 text-center text-xs leading-tight font-semibold text-tm-ink">{name}</span>
    </>
  );

  const box = 'flex flex-col items-center gap-1.5 rounded-[8px] p-2.5';

  return current ? (
    <div aria-current="true" className={cn(box, 'ring-1 ring-tm-green/25 ring-inset')}>
      {body}
    </div>
  ) : (
    <a
      href={withUtm(app)}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(box, 'group outline-none transition-colors hover:bg-tm-mist focus-visible:bg-tm-mist')}
    >
      {body}
    </a>
  );
}

export function AppSwitcher({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    <Popover>
      <PopoverTrigger
        title="ForestCloud apps"
        aria-label="ForestCloud apps"
        className="flex size-[38px] shrink-0 items-center justify-center rounded-[10px] text-tm-green transition-colors hover:bg-tm-mist data-[state=open]:bg-tm-mist"
      >
        <AppSwitcherIcon className="size-5" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={12}
        style={productFont.style}
        className="w-[min(22rem,calc(100vw-24px))] gap-0 rounded-[12px] bg-white p-0"
      >
        <div className="flex items-center gap-2.5 border-b border-tm-line px-3.5 pt-3 pb-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-[8px] bg-tm-mist text-tm-green">
            <AppSwitcherIcon className="size-4" />
          </span>
          <div className="leading-tight">
            <p className="text-sm font-bold text-tm-ink">ForestCloud</p>
            <p className="text-[11px] text-tm-body">by Plant-for-the-Planet</p>
          </div>
        </div>
        <div className="max-h-[60vh] overflow-y-auto px-2 pt-1 pb-2">
          {GROUPS.map(({ label, apps }) => (
            <div key={label} className="pt-1.5">
              <p className="px-1.5 pt-1 pb-1 text-xs font-semibold text-tm-body">{label}</p>
              <div className="grid grid-cols-3 gap-0.5">
                {apps
                  .filter(app => isAuthenticated || !app.signedInOnly)
                  .map(app => (
                    <Tile key={app.id} app={app} />
                  ))}
              </div>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
