import Image from 'next/image';
import dashboardPhoto from '@/assets/product-dashboard.webp';
import forestPhoto from '@/assets/product-forest-drone.jpg';
import { cn } from '@/lib/utils';

/**
 * Pictures for the features that live on a screen, not in the field. They are
 * drawn, except for the dashboard. All sizes inside are in `em` and the base
 * follows the width of the picture, so a card and a page header look the same.
 */
function Screen({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div
      role="img"
      aria-label={label}
      className="@container relative aspect-[1.12] w-full overflow-hidden rounded-[12px] bg-tm-canopy"
    >
      <div
        aria-hidden="true"
        className={cn(
          'absolute inset-x-[7%] top-[9%] bottom-0 overflow-hidden rounded-t-[10px] border border-b-0 border-tm-rule bg-white text-[length:clamp(11px,3.6cqw,20px)] leading-[1.35] text-tm-ink',
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function DashboardVisual({ priority }: { priority?: boolean }) {
  return (
    <div className="relative aspect-[1.12] w-full overflow-hidden rounded-[12px] bg-tm-canopy">
      <div className="absolute top-[9%] left-[7%] w-[178%] overflow-hidden rounded-[8px] border border-tm-rule">
        <Image
          src={dashboardPhoto}
          alt="The overview page of an example project in the TreeMapper dashboard, with totals for trees and species"
          sizes="(min-width: 1024px) 1000px, 180vw"
          priority={priority}
          className="h-auto w-full"
        />
      </div>
    </div>
  );
}

const IMPACT_NUMBERS = [
  ['12,480', 'trees'],
  ['23', 'species'],
  ['41 ha', 'restored'],
];

export function ImpactPageVisual() {
  return (
    <Screen label="Example of an Impact Page: a cover photo of a forest, the project name, and totals for trees, species and area">
      <div className="relative h-[46%]">
        <Image src={forestPhoto} alt="" fill sizes="560px" className="object-cover object-[50%_72%]" />
        <div className="absolute inset-x-0 bottom-0 bg-black/60 px-[1em] py-[.6em] text-white">
          <div className="text-[1.35em] leading-tight font-extrabold">Example forest</div>
          <div className="text-[.95em]">Restoring land since 2019</div>
        </div>
      </div>
      <div className="grid grid-cols-3 border-b border-tm-line">
        {IMPACT_NUMBERS.map(([value, label]) => (
          <div key={label} className="border-l border-tm-line px-[.9em] py-[.75em] first:border-l-0">
            <div className="text-[1.25em] font-extrabold text-tm-green tabular-nums">{value}</div>
            <div className="text-tm-body">{label}</div>
          </div>
        ))}
      </div>
      <div className="px-[1em] pt-[.8em]">
        <div className="mb-[.5em] font-bold">Where we work</div>
        <svg viewBox="0 0 300 90" className="w-full">
          <rect width="300" height="90" rx="6" fill="#eaf1e2" />
          <path d="M0 66 C60 50 110 78 170 58 S260 34 300 44" fill="none" stroke="#cfe3ee" strokeWidth="9" />
          <path d="M42 18 L96 12 L112 40 L70 52 L36 42 Z" fill="#68b030" fillOpacity=".35" stroke="#007a49" strokeWidth="2.5" />
          <path d="M190 12 L246 8 L258 28 L206 40 Z" fill="#68b030" fillOpacity=".35" stroke="#007a49" strokeWidth="2.5" />
        </svg>
      </div>
    </Screen>
  );
}

const PHONES = [
  { model: 'Galaxy A15', app: 'App 3.0.9', state: 'All sent', ok: true },
  { model: 'Redmi Note 13', app: 'App 3.0.9', state: '14 waiting', ok: false },
  { model: 'iPhone 13', app: 'App 3.0.9', state: 'All sent', ok: true },
  { model: 'Moto G54', app: 'App 3.0.6', state: 'Update app', ok: false },
];

export function DevicesVisual() {
  return (
    <Screen label="Example list of four team phones: two have sent everything, one has 14 records waiting and one needs an app update">
      <div className="flex items-baseline justify-between border-b border-tm-line px-[1em] py-[.8em]">
        <span className="text-[1.15em] font-extrabold">Devices</span>
        <span className="text-tm-body">Example project</span>
      </div>
      {PHONES.map(({ model, app, state, ok }) => (
        <div key={model} className="flex items-center gap-[.8em] border-b border-tm-line px-[1em] py-[.72em]">
          <svg viewBox="0 0 20 32" className="h-[2.3em] shrink-0">
            <rect x="1.25" y="1.25" width="17.5" height="29.5" rx="3.5" fill="#fff" stroke="#4d5153" strokeWidth="2" />
            <path d="M7.5 26.5h5" stroke="#4d5153" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <span className="flex-1">
            <span className="block font-bold">{model}</span>
            <span className="block text-tm-body">{app}</span>
          </span>
          <span className={cn('font-bold', ok ? 'text-tm-green' : 'text-[#a4510b]')}>{state}</span>
        </div>
      ))}
    </Screen>
  );
}

/** Made-up numbers. */
const TREES_PER_MONTH = [
  ['Jan', 120],
  ['Feb', 180],
  ['Mar', 240],
  ['Apr', 410],
  ['May', 760],
  ['Jun', 980],
  ['Jul', 870],
  ['Aug', 520],
] as const;

export function DataExplorerVisual() {
  const max = Math.max(...TREES_PER_MONTH.map(([, trees]) => trees));

  return (
    <Screen label="Example chart of trees planted per month from January to August, highest in June with 980 trees">
      <div className="flex h-full flex-col px-[1.1em] pt-[1em] pb-[.9em]">
        <div className="text-[1.15em] font-extrabold">Trees planted per month</div>
        <div className="mb-[1em] text-tm-body">Example data</div>
        <div className="flex flex-1 items-end gap-[.55em] border-b border-tm-rule">
          {TREES_PER_MONTH.map(([month, trees]) => (
            <div key={month} className="flex h-full flex-1 flex-col items-center justify-end">
              {trees === max && <span className="mb-[.2em] font-bold tabular-nums">{trees}</span>}
              <span
                style={{ height: `${(trees / max) * 82}%` }}
                className="w-full rounded-t-[3px] bg-tm-green"
              />
            </div>
          ))}
        </div>
        <div className="flex gap-[.55em] pt-[.4em] text-tm-body">
          {TREES_PER_MONTH.map(([month]) => (
            <span key={month} className="flex-1 text-center">
              {month}
            </span>
          ))}
        </div>
      </div>
    </Screen>
  );
}
