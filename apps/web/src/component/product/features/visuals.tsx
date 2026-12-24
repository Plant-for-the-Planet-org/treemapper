import Image, { type StaticImageData } from 'next/image';
import fencingPhoto from '@/assets/intervention-fencing.jpg';
import maintenancePhoto from '@/assets/intervention-maintenance.jpg';
import plantingPhoto from '@/assets/intervention-planting.jpg';
import garminPhoto from '@/assets/product-features/garmin.jpg';
import plotPhoto from '@/assets/product-features/plot.jpg';
import teamPhoto from '@/assets/product-features/team.jpg';
import youngTreePhoto from '@/assets/product-projects/yucatan.jpg';
import { cn } from '@/lib/utils';
import { SITE_OUTLINES, esri } from '../satellite';

export { DashboardVisual, DataExplorerVisual, DevicesVisual, ImpactPageVisual } from './screenVisuals';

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
  photoClassName,
  credit,
  children,
}: {
  photo: StaticImageData;
  alt: string;
  sizes?: string;
  priority?: boolean;
  photoClassName?: string;
  /** Who the photo is from, for photos that are not our own. */
  credit?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={frame}>
      <Image
        src={photo}
        alt={alt}
        fill
        sizes={sizes}
        priority={priority}
        className={cn('object-cover', photoClassName)}
      />
      {credit && <Credit>{credit}</Credit>}
      {children}
    </div>
  );
}

function Credit({ children }: { children: React.ReactNode }) {
  return (
    <span className="absolute top-2.5 left-2.5 max-w-[90%] rounded-[5px] bg-black/60 px-1.5 py-0.5 text-[11px] leading-[1.45] text-white">
      {children}
    </span>
  );
}

/**
 * Satellite picture with shapes on top. The shapes use the 640x480 space of
 * the picture, and both are cropped the same way, so they stay in place.
 */
function SatelliteFrame({
  bbox,
  alt,
  shapes,
  children,
}: {
  bbox: string;
  alt: string;
  shapes: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className={cn(frame, 'bg-[#1d3a24]')}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={esri(bbox, 1024, 768)} alt={alt} loading="lazy" className="absolute inset-0 size-full object-cover" />
      <svg
        viewBox="0 0 640 480"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="absolute inset-0 size-full"
      >
        {shapes}
      </svg>
      <Credit>Imagery: Esri</Credit>
      {children}
    </div>
  );
}

export const frame = 'relative aspect-[1.12] w-full overflow-hidden rounded-[12px] bg-tm-mist';

const overlay = 'absolute rounded-[10px] bg-white text-[12.5px] leading-[1.4] text-tm-ink shadow-[0_4px_16px_rgba(0,0,0,.22)]';

export interface VisualProps {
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

export function InterventionVisual({ priority }: VisualProps) {
  return (
    <Frame
      photo={fencingPhoto}
      priority={priority}
      photoClassName="object-[60%_50%]"
      credit="Acción Andina / FAB"
      alt="A person unrolls fence wire beside wooden posts, with an example record: fencing, on 12 March, marked as an area, with 3 photos"
    >
      <div aria-hidden="true" className={cn(overlay, 'bottom-3.5 left-3.5 w-[168px] p-3')}>
        <div className="mb-1.5 text-[13.5px] font-bold">Fencing</div>
        <ExampleRows
          rows={[
            ['Date', '12 March'],
            ['Place', 'Area'],
            ['Photos', '3'],
          ]}
        />
      </div>
    </Frame>
  );
}

function ExampleRows({ rows }: { rows: [string, string][] }) {
  return rows.map(([label, value]) => (
    <div key={label} className="flex justify-between gap-2 border-t border-tm-line py-1">
      <span className="text-tm-body">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
    </div>
  ));
}

/**
 * A wider view than `SITES_BBOX` in satellite.ts, with room for the list in the corner. The
 * transform puts the outlines, drawn for `SITES_BBOX`, in the right place.
 */
const WIDE_SITES_BBOX = '-90.328,18.592,-90.028,18.817';
const TO_WIDE_SITES = 'translate(160 21.333) scale(.66667)';

export function SiteVisual() {
  return (
    <SatelliteFrame
      bbox={WIDE_SITES_BBOX}
      alt="Satellite picture of farmland and forest in Yucatán, with the outlines of four project sites"
      shapes={
        <g transform={TO_WIDE_SITES} fill="#68b030" fillOpacity={0.35} stroke="#fff" strokeWidth={4} strokeLinejoin="round">
          {SITE_OUTLINES.map(d => (
            <path key={d} d={d} />
          ))}
        </g>
      }
    >
      <div aria-hidden="true" className={cn(overlay, 'bottom-3.5 left-3.5 w-[126px] p-2.5')}>
        <div className="mb-1.5 text-[13.5px] font-bold">Example sites</div>
        <ExampleRows
          rows={[
            ['North', 'Planting'],
            ['West', 'Planted'],
            ['South', 'Planted'],
          ]}
        />
      </div>
    </SatelliteFrame>
  );
}

export function SingleTreeVisual({ priority }: VisualProps) {
  return (
    <Frame
      photo={youngTreePhoto}
      priority={priority}
      photoClassName="object-[50%_35%]"
      alt="A young tree in an open field in Yucatán, with an example height history: 0.4 metres in 2024, 1.1 in 2025 and 1.9 in 2026"
    >
      <div aria-hidden="true" className={cn(overlay, 'right-3.5 bottom-3.5 w-[150px] p-3')}>
        <div className="mb-1.5 text-[13.5px] font-bold">Height, example</div>
        <ExampleRows
          rows={[
            ['2024', '0.4 m'],
            ['2025', '1.1 m'],
            ['2026', '1.9 m'],
          ]}
        />
      </div>
    </Frame>
  );
}

export function MultipleTreesVisual({ priority }: VisualProps) {
  return (
    <Frame
      photo={plantingPhoto}
      priority={priority}
      credit="Plant With Purpose"
      alt="A community planting day on a green hillside in Burundi, with an example record: 2.4 hectares, 120 grevillea, 80 African cherry and 40 avocado trees"
    >
      <div aria-hidden="true" className={cn(overlay, 'inset-x-3.5 bottom-3.5 px-3 pt-2.5 pb-2')}>
        <div className="mb-1 flex justify-between">
          <span className="text-[13.5px] font-bold">240 trees</span>
          <span className="text-tm-body">Example, 2.4 ha</span>
        </div>
        <ExampleRows
          rows={[
            ['Grevillea', '120'],
            ['African cherry', '80'],
            ['Avocado', '40'],
          ]}
        />
      </div>
    </Frame>
  );
}

/** Tracks near the Yucatán sites. The route follows the ones in the picture. */
const PATROL_BBOX = '-90.240,18.760,-90.200,18.790';
const PATROL_ROUTE =
  'M145 392 L149 300 L152 200 L156 130 L160 62 L200 78 L235 95 L280 114 L328 133 L331 165 L335 195 L312 213 L290 230 L258 255 L247 290 L235 322 L212 350 L190 375 Z';
const PATROL_PHOTOS = [
  { x: 154, y: 165 },
  { x: 300, y: 122 },
  { x: 247, y: 290 },
];

export function PatrolVisual() {
  return (
    <SatelliteFrame
      bbox={PATROL_BBOX}
      alt="Satellite picture of forest and tracks, with an example patrol: a 5.9 kilometre loop with three photos"
      shapes={
        <>
          <path d={PATROL_ROUTE} fill="none" stroke="#fff" strokeWidth={10} strokeLinejoin="round" />
          <path d={PATROL_ROUTE} fill="none" stroke="#007a49" strokeWidth={5.5} strokeLinejoin="round" />
          {PATROL_PHOTOS.map(({ x, y }) => (
            <circle key={x} cx={x} cy={y} r={11} fill="#fff" stroke="#007a49" strokeWidth={5} />
          ))}
        </>
      }
    >
      <div aria-hidden="true" className={cn(overlay, 'right-3.5 bottom-3.5 w-[138px] p-3')}>
        <div className="mb-1.5 text-[13.5px] font-bold">Example patrol</div>
        <ExampleRows
          rows={[
            ['Distance', '5.9 km'],
            ['Time', '1 h 42'],
            ['Photos', '3'],
          ]}
        />
      </div>
    </SatelliteFrame>
  );
}

export function FormVisual({ priority }: VisualProps) {
  return (
    <Frame
      photo={maintenancePhoto}
      priority={priority}
      // Zoomed in from the top, to cut off the GPS stamp in the photo's corner.
      photoClassName="origin-top scale-[1.12]"
      credit="Itombwe Génération pour l’Humanité"
      alt="A man clears plants from around a young tree, with an example form that asks for soil moisture and grass height"
    >
      <div aria-hidden="true" className={cn(overlay, 'inset-x-3.5 bottom-3.5 px-3 pt-2.5 pb-3')}>
        <div className="mb-1.5 font-semibold">Soil moisture</div>
        <div className="mb-2.5 grid grid-cols-3 gap-1.5 text-center font-semibold">
          {['Dry', 'Moist', 'Wet'].map(option => (
            <span
              key={option}
              className={cn(
                'rounded-[7px] border py-1',
                option === 'Moist' ? 'border-tm-green bg-tm-green text-white' : 'border-tm-rule text-tm-body',
              )}
            >
              {option}
            </span>
          ))}
        </div>
        <div className="flex items-center justify-between">
          <span className="font-semibold">Grass height</span>
          <span className="rounded-[7px] border border-tm-rule px-2.5 py-1">30 cm</span>
        </div>
      </div>
    </Frame>
  );
}
