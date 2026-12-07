'use client';

import { useEffect, useRef, useState } from 'react';
import { Globe2, Trees, Users } from 'lucide-react';
import { cn } from '@/lib/utils';

type Stats = { users: number; projects: number; countries: number };

/**
 * Live headline numbers from `GET /api/platform-stats` (public, cached an hour
 * on the server). If the call fails the band hides itself: the page never
 * shows a made-up number in place of a real one.
 */
async function loadStats(): Promise<Stats | null> {
  try {
    const res = await fetch('/api/server/platform-stats');
    if (!res.ok) return null;
    const body = await res.json();
    const data = body?.data;
    if (!data || typeof data.users !== 'number') return null;
    return { users: data.users, projects: data.projects, countries: data.countries };
  } catch {
    return null;
  }
}

/** Round down so the claim always holds: 2,696 reads "2,600+", 130 stays 130. */
function headline(value: number): { value: number; plus: boolean } {
  if (value < 1000) return { value, plus: false };
  return { value: Math.floor(value / 100) * 100, plus: true };
}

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
  label,
  detail,
  start,
}: {
  icon: typeof Users;
  value: number;
  label: string;
  detail: string;
  start: boolean;
}) {
  const { value: target, plus } = headline(value);
  const shown = useCountUp(target, start);

  return (
    <div className="group relative flex flex-col items-center px-6 py-8 text-center sm:py-10">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-tm-green text-white shadow-[0_3px_10px_rgba(0,122,73,.22)] transition-transform duration-300 group-hover:-translate-y-0.5">
        <Icon size={22} strokeWidth={2.2} />
      </div>
      <div
        className="text-[44px] leading-none font-extrabold tracking-[-1.6px] text-tm-ink tabular-nums sm:text-[52px]"
        aria-label={`${fmt.format(target)}${plus ? '+' : ''} ${label}`}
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

function StatSkeleton() {
  return (
    <div className="flex flex-col items-center px-6 py-8 sm:py-10" aria-hidden="true">
      <div className="mb-4 h-12 w-12 animate-pulse rounded-full bg-tm-green/10" />
      <div className="h-[44px] w-36 animate-pulse rounded-[10px] bg-tm-green/10 sm:h-[52px]" />
      <div className="mt-3 h-4 w-24 animate-pulse rounded-full bg-tm-green/10" />
      <div className="mt-2 h-3 w-40 animate-pulse rounded-full bg-tm-green/10" />
    </div>
  );
}

export function PlatformStats() {
  const [stats, setStats] = useState<Stats | null | undefined>(undefined);
  const [inView, setInView] = useState(false);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    let alive = true;
    loadStats().then(result => {
      if (alive) setStats(result);
    });
    return () => {
      alive = false;
    };
  }, []);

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
  }, [stats]);

  // Failed to load: drop the band rather than show a placeholder figure.
  if (stats === null) return null;

  const items = stats
    ? [
        {
          icon: Users,
          value: stats.users,
          label: 'People mapping trees',
          detail: 'Field teams, planters and partners with an account.',
        },
        {
          icon: Trees,
          value: stats.projects,
          label: 'Restoration projects',
          detail: 'Projects tracking planting and restoration work.',
        },
        {
          icon: Globe2,
          value: stats.countries,
          label: 'Countries',
          detail: 'Where projects and their teams are based.',
        },
      ]
    : null;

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
          {items
            ? items.map(item => <Stat key={item.label} {...item} start={inView} />)
            : [0, 1, 2].map(i => <StatSkeleton key={i} />)}
        </div>

        <p className="mt-4 text-center text-[12px] text-tm-muted">Live from the TreeMapper platform, updated every hour.</p>
      </div>
    </section>
  );
}
