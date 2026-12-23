import Image, { type StaticImageData } from 'next/image';
import garminPhoto from '@/assets/product-features/garmin.jpg';
import plotPhoto from '@/assets/product-features/plot.jpg';
import teamPhoto from '@/assets/product-features/team.jpg';
import { cn } from '@/lib/utils';

/**
 * The picture for each feature: a field photo, with a small piece of the
 * product drawn on top. The photos are cut to this frame, so the pins on the
 * team photo land on the people. Keep the aspect ratio.
 */
function Frame({
  photo,
  alt,
  sizes = '(min-width: 1024px) 560px, 100vw',
  priority,
  children,
}: {
  photo: StaticImageData;
  alt: string;
  sizes?: string;
  priority?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="relative aspect-[1.12] w-full overflow-hidden rounded-[12px] bg-tm-mist">
      <Image src={photo} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" />
      {children}
    </div>
  );
}

const overlay = 'absolute rounded-[10px] bg-white text-[12.5px] leading-[1.4] text-tm-ink shadow-[0_4px_16px_rgba(0,0,0,.22)]';

interface VisualProps {
  priority?: boolean;
}

export function PlotVisual({ priority }: VisualProps) {
  return (
    <Frame
      photo={plotPhoto}
      priority={priority}
      alt="A person standing next to a numbered tree inside a circular monitoring plot in Yucatán"
    />
  );
}

/** Made-up people. `pin` is where each one stands in the photo, in percent. */
const EXAMPLE_TEAM = [
  { initials: 'AM', role: 'Admin', sites: 'All sites', pin: { left: '17.6%', top: '19.5%' } },
  { initials: 'JC', role: 'Contributor', sites: '2 sites', pin: { left: '49%', top: '20.5%' } },
  { initials: 'LR', role: 'Contributor', sites: '1 site', pin: { left: '65.5%', top: '35%' } },
];

export function TeamVisual({ priority }: VisualProps) {
  return (
    <Frame
      photo={teamPhoto}
      priority={priority}
      alt="A field team planting trees across open land in Yucatán, with an example team list: one admin with all sites, two contributors with one or two sites"
    >
      <div aria-hidden="true">
        {EXAMPLE_TEAM.map(({ initials, pin }) => (
          <span
            key={initials}
            style={pin}
            className="absolute flex size-[30px] -translate-x-1/2 -translate-y-full items-center justify-center rounded-full border-2 border-white bg-tm-green text-[11px] font-bold text-white shadow-[0_2px_6px_rgba(0,0,0,.35)]"
          >
            {initials}
          </span>
        ))}
        <div className={cn(overlay, 'inset-x-3.5 bottom-3.5 px-3 pt-2.5 pb-2')}>
          <div className="mb-1 flex justify-between">
            <span className="text-[13.5px] font-bold">Team</span>
            <span className="text-tm-body">Example project</span>
          </div>
          {EXAMPLE_TEAM.map(({ initials, role, sites }) => (
            <div
              key={initials}
              className="grid grid-cols-[24px_1fr_auto] items-center gap-2 border-t border-tm-line py-1"
            >
              <span className="flex size-[22px] items-center justify-center rounded-full bg-tm-edge text-[9.5px] font-bold text-tm-green">
                {initials}
              </span>
              <span className={cn('font-semibold', role === 'Admin' && 'text-tm-green')}>{role}</span>
              <span className="text-tm-body">{sites}</span>
            </div>
          ))}
        </div>
      </div>
    </Frame>
  );
}

/** Garmin's signal scale as bars, out of 4. */
export function SignalBars({ level }: { level: number }) {
  return (
    <span aria-hidden="true" className="flex items-end gap-0.5">
      {[6, 9, 12, 15].map((height, i) => (
        <span
          key={height}
          style={{ height }}
          className={cn('w-1 rounded-[2px]', i < level ? 'bg-tm-green' : 'bg-tm-rule')}
        />
      ))}
    </span>
  );
}

export function GarminVisual({ priority }: VisualProps) {
  return (
    <Frame
      photo={garminPhoto}
      priority={priority}
      alt="A handheld GPS on the ground next to a young tree, sending its live position to TreeMapper with an excellent signal"
    >
      <div aria-hidden="true" className={cn(overlay, 'right-3.5 bottom-3.5 w-[158px] p-3')}>
        <div className="text-[13.5px] font-bold">Live position</div>
        <div className="mt-1.5 mb-2.5 flex items-end gap-[7px] text-xs text-tm-body">
          <SignalBars level={4} />
          Excellent (4 of 4)
        </div>
        <div className="rounded-[7px] bg-tm-green py-[7px] text-center font-semibold text-white">Use this position</div>
      </div>
    </Frame>
  );
}
