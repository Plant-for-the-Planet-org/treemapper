'use client';

import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PROJECT_STORIES, type ProjectStory } from './projectStories';

/**
 * Headline numbers for the product page, typed in by hand.
 *
 * Updated by hand about once a month, at deploy. There is deliberately no API
 * for these counts, so the numbers cannot be pulled from the server by anyone.
 * Round down and keep each one at or below the real figure, so the claim
 * always holds. Set `plus` when the real figure is higher than the one shown.
 */
const STATS = [
  { value: 2500, plus: true, label: 'people record trees' },
  { value: 1700, plus: true, label: 'projects on the map' },
  { value: 130, plus: false, label: 'countries' },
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

function Stat({ value, plus, label, start }: (typeof STATS)[number] & { start: boolean }) {
  const shown = useCountUp(value, start);

  return (
    <div>
      <div
        className="text-[32px] leading-none font-extrabold tracking-[-1px] text-white tabular-nums sm:text-[44px]"
        aria-hidden="true"
      >
        {fmt.format(shown)}
        {plus && '+'}
      </div>
      <div className="mt-2 text-[13px] leading-snug text-tm-canopy/85 sm:text-[15px]">
        <span className="sr-only">
          {fmt.format(value)}
          {plus && '+'}{' '}
        </span>
        {label}
      </div>
    </div>
  );
}

function StoryCard({ story, position }: { story: ProjectStory; position: string }) {
  return (
    <li
      aria-label={position}
      className="relative flex h-[420px] w-[88%] shrink-0 snap-start flex-col justify-end overflow-hidden rounded-[12px] sm:h-[380px]"
    >
      <Image
        src={story.photo}
        alt={story.alt}
        fill
        sizes="(min-width: 1024px) 600px, 88vw"
        className={cn('object-cover', story.photoClassName)}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(180deg,transparent_32%,rgba(0,51,51,.72)_66%,rgba(0,51,51,.95)_100%)]"
      />
      <div className="relative p-5 sm:p-6">
        <div className="mb-1.5 text-[13px] font-bold text-tm-canopy">
          {story.name}, {story.country}
        </div>
        <h3 className="mb-2 text-xl leading-[1.2] font-extrabold text-balance text-white sm:text-2xl">
          {story.headline}
        </h3>
        <p className="max-w-[500px] text-sm leading-[1.55] text-pretty text-white/90">{story.text}</p>
      </div>
    </li>
  );
}

const arrowButton =
  'flex size-10 items-center justify-center rounded-full bg-white text-tm-deep transition-colors hover:bg-tm-canopy disabled:pointer-events-none disabled:opacity-40';

const AUTOPLAY_MS = 5000;

/** Distance from the start of one card to the start of the next. */
function cardStep(list: HTMLUListElement) {
  const [first, second] = Array.from(list.children) as HTMLElement[];
  return second.offsetLeft - first.offsetLeft;
}

/** Native scroll-snap, so touch and trackpad work without a carousel library. */
function StoryCarousel() {
  const listRef = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);
  const count = PROJECT_STORIES.length;

  /** The visitor's own choice, from the pause button. */
  const [playing, setPlaying] = useState(true);
  /** Short holds while someone is reading, tabbing through or swiping. */
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const autoplay = playing && onScreen && !hovered && !focused && !touching;

  const handleScroll = () => {
    const list = listRef.current;
    if (list) setIndex(Math.min(count - 1, Math.max(0, Math.round(list.scrollLeft / cardStep(list)))));
  };

  const goTo = useCallback((next: number) => {
    const list = listRef.current;
    if (!list) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({ left: next * cardStep(list), behavior: reduceMotion ? 'auto' : 'smooth' });
  }, []);

  // Nothing moves by itself for people who ask for less motion.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(false);
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.5 });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  // Restarts on every card change, so a manual move also gets its full 5 seconds.
  useEffect(() => {
    if (!autoplay) return;
    const timer = setTimeout(() => goTo((index + 1) % count), AUTOPLAY_MS);
    return () => clearTimeout(timer);
  }, [autoplay, index, count, goTo]);

  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label="Projects using TreeMapper"
      className="min-w-0"
      // Mouse only: a tap also fires enter, and would hold the carousel for good.
      onPointerEnter={e => e.pointerType === 'mouse' && setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      // Keyboard focus only: a clicked arrow keeps focus after the mouse leaves.
      onFocus={e => setFocused(e.target.matches(':focus-visible'))}
      onBlur={() => setFocused(false)}
      onTouchStart={() => setTouching(true)}
      onTouchEnd={() => setTouching(false)}
      onTouchCancel={() => setTouching(false)}
    >
      <ul
        ref={listRef}
        onScroll={handleScroll}
        // Focusable so the arrow keys scroll it.
        tabIndex={0}
        aria-label="Project stories"
        className="relative flex snap-x snap-mandatory gap-3.5 overflow-x-auto rounded-[12px] [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white [&::-webkit-scrollbar]:hidden"
      >
        {PROJECT_STORIES.map((story, i) => (
          <StoryCard key={story.name} story={story} position={`${i + 1} of ${count}`} />
        ))}
      </ul>

      <div className="mt-4 flex justify-end">
        <div className="flex shrink-0 items-center gap-3">
          <button
            type="button"
            aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}
            onClick={() => setPlaying(p => !p)}
            className="flex size-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/15"
          >
            {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
          <button
            type="button"
            aria-label="Previous project"
            disabled={index === 0}
            onClick={() => goTo(index - 1)}
            className={arrowButton}
          >
            <ChevronLeft className="size-5" />
          </button>
          <span aria-live={autoplay ? 'off' : 'polite'} className="min-w-[46px] text-center text-[13px] font-bold text-white tabular-nums">
            {index + 1} / {count}
          </span>
          <button
            type="button"
            aria-label="Next project"
            disabled={index === count - 1}
            onClick={() => goTo(index + 1)}
            className={arrowButton}
          >
            <ChevronRight className="size-5" />
          </button>
        </div>
      </div>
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
      className="bg-tm-deep px-5 py-12 sm:px-8 md:px-14 md:py-16"
    >
      <div className="mx-auto grid max-w-[1168px] gap-9 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-14">
        <div>
          <h2 className="mb-7 text-2xl leading-[1.2] font-extrabold tracking-[-.4px] text-balance text-white sm:text-[28px]">
            Trees on record, all over the world
          </h2>
          <div className="grid grid-cols-3 gap-4 lg:grid-cols-1 lg:gap-7">
            {STATS.map(item => (
              <Stat key={item.label} {...item} start={inView} />
            ))}
          </div>
        </div>

        <StoryCarousel />
      </div>
    </section>
  );
}
