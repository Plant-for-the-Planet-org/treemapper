'use client';

import { useEffect, useRef, useState } from 'react';
import { Globe2, Trees, Users } from 'lucide-react';
import { cn } from '@/lib/utils';

import counts from './platform-stats.json';

/**
 * Headline numbers for the product page.
 *
 * Baked in at deploy, never fetched by the browser. The Dockerfile runs
 * `apps/web/scripts/fetch-platform-stats.mjs` before `next build`, which reads
 * production's `GET /api/platform-stats`, rounds each count down (2,728 shows
 * as 2,700+) and rewrites `platform-stats.json`. If that fetch fails, the
 * numbers committed in the JSON are used, so keep them at or below the real
 * figures.
 */
const STATS = [
  {
    icon: Users,
    ...counts.users,
    label: 'TreeMapper users',
    detail: 'Field teams, planters and partners',
  },
  {
    icon: Trees,
    ...counts.projects,
    label: 'Active projects',
    detail: 'Projects mapping and monitoring the trees',
  },
  {
    icon: Globe2,
    ...counts.countries,
    label: 'Countries',
    detail: 'With TreeMapper projects on the ground',
  },
];

const fmt = new Intl.NumberFormat('en-US');

/** Counts up from 0 once the band scrolls into view. Skipped for reduced motion. */
function useCountUp(target: number, start: boolean, duration = 1400) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!start) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(target);
      return;
    }
    let frame = 0;
    const begin = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - begin) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, start, duration]);

  return value;
}

function Stat({
  icon: Icon,
  value,
  plus,
  label,
  detail,
  start,
}: (typeof STATS)[number] & { start: boolean }) {
  const shown = useCountUp(value, start);

  return (
    <div className="group relative flex flex-col items-center px-6 py-8 text-center sm:py-10">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-tm-green text-white shadow-[0_3px_10px_rgba(0,122,73,.22)] transition-transform duration-300 group-hover:-translate-y-0.5">
        <Icon size={22} strokeWidth={2.2} />
      </div>
      <div
        className="text-[44px] leading-none font-extrabold tracking-[-1.6px] text-tm-ink tabular-nums sm:text-[52px]"
        aria-label={`${fmt.format(value)}${plus ? '+' : ''} ${label}`}
      >
        <span aria-hidden="true">
          {fmt.format(shown)}
          {plus && <span className="text-tm-green">+</span>}
        </span>
      </div>
      <div className="mt-3 text-[15px] font-extrabold text-tm-green">{label}</div>
      <div className="mt-1 max-w-[220px] text-[13px] leading-snug text-tm-muted">{detail}</div>
    </div>
  );
}

export function PlatformStats() {
  const [inView, setInView] = useState(false);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      ref={ref}
      aria-label="TreeMapper in numbers"
      className="relative overflow-hidden border-b border-tm-line bg-tm-cream px-5 py-12 sm:px-8 md:px-14 md:py-16"
    >
      {/* Soft canopy glow behind the numbers */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 mx-auto h-[260px] max-w-[900px] -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(0,122,73,.08),transparent)]"
      />

      <div className="relative mx-auto max-w-[1168px]">
        <div className="mb-2 text-center text-xs font-extrabold tracking-[1.4px] text-tm-green uppercase">
          TreeMapper in numbers
        </div>
        <h2 className="mx-auto mb-8 max-w-[620px] text-center text-2xl leading-[1.2] font-extrabold tracking-[-.6px] text-pretty text-tm-ink sm:text-[28px]">
          Used by restoration teams all over the world
        </h2>

        <div
          className={cn(
            'grid grid-cols-1 rounded-[20px] border border-tm-edge bg-white shadow-[0_3px_10px_rgba(0,0,0,.04)] sm:grid-cols-3',
            'divide-y divide-tm-edge sm:divide-x sm:divide-y-0',
          )}
        >
          {STATS.map(item => (
            <Stat key={item.label} {...item} start={inView} />
          ))}
        </div>
      </div>
    </section>
  );
}
