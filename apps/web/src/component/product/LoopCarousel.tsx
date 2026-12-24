'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/** The list is drawn three times. The visitor stays in the middle one, so there is always a next card on both sides. */
const COPIES = 3;
/** No scroll event for this long means the list has come to rest. */
const SETTLE_MS = 140;
/** Speed of the `glide` motion, in pixels per second. Slow enough to read a card as it passes. */
const GLIDE_SPEED = 45;

const controlButton =
  'flex size-10 items-center justify-center rounded-full border border-tm-rule bg-white text-tm-green transition-colors hover:bg-tm-mist';

/** Distance from the start of one card to the start of the next. Not `offsetLeft`, which is rounded: over 39 cards that adds up. */
function cardStep(list: HTMLUListElement) {
  const [first, second] = Array.from(list.children) as HTMLElement[];
  return second.getBoundingClientRect().left - first.getBoundingClientRect().left;
}

/**
 * A card slider that never ends and moves by itself: card by card (`step`), or
 * without a stop (`glide`).
 *
 * It is a plain scrolling list, so touch, trackpad and arrow keys work without
 * a carousel library. Only `step` snaps to the cards; snapping would fight a
 * list that never rests. When it comes to rest on a card of the
 * first or last copy, it jumps to the same card in the middle copy. The two
 * look the same, so the jump cannot be seen.
 *
 * It holds while someone points at it, tabs through it or swipes, and while it
 * is off screen. With reduced motion it does not play by itself.
 */
export function LoopCarousel<T>({
  items,
  getKey,
  renderItem,
  label,
  itemClassName,
  motion = 'step',
  autoplayMs = 4500,
  header,
}: {
  items: T[];
  getKey: (item: T) => string;
  /** `tabIndex` is -1 on the copies, so a card's link gets it once in the tab order. Pass it on. */
  renderItem: (item: T, tabIndex: 0 | -1) => React.ReactNode;
  label: string;
  /** Sets the card width. Leave room for part of the next card. */
  itemClassName: string;
  /** `glide` also leaves out the card counter. */
  motion?: 'step' | 'glide';
  /** How long a card stays in `step` motion. */
  autoplayMs?: number;
  /** Goes above the list, with the buttons next to it instead of below the list. */
  header?: React.ReactNode;
}) {
  const count = items.length;
  const listRef = useRef<HTMLUListElement>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Card a running move is heading to, so quick clicks add up instead of getting lost. */
  const target = useRef<number | null>(null);
  const touchingRef = useRef(false);
  /** An arrow or a swipe is still moving the list. The glide waits for it to come to rest. */
  const movingRef = useRef(false);

  const [index, setIndex] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const autoplay = !reduceMotion && onScreen && !hovered && !focused && !touching;

  const settle = useCallback(() => {
    const list = listRef.current;
    if (!list || touchingRef.current) return;
    target.current = null;
    movingRef.current = false;
    const step = cardStep(list);
    const position = Math.round(list.scrollLeft / step);
    const middle = (position % count) + count;
    if (position !== middle) {
      list.scrollTo({ left: list.scrollLeft + (middle - position) * step, behavior: 'instant' });
    }
  }, [count]);

  const queueSettle = useCallback(() => {
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(settle, SETTLE_MS);
  }, [settle]);

  const handleScroll = () => {
    const list = listRef.current;
    if (!list) return;
    setIndex(Math.round(list.scrollLeft / cardStep(list)) % count);
    queueSettle();
  };

  const move = useCallback((by: number) => {
    const list = listRef.current;
    if (!list) return;
    const step = cardStep(list);
    const from = target.current ?? Math.round(list.scrollLeft / step);
    const next = Math.max(0, Math.min(from + by, count * COPIES - 1));
    target.current = next;
    movingRef.current = true;
    queueSettle();
    list.scrollTo({ left: next * step, behavior: reduceMotion ? 'instant' : 'smooth' });
  }, [count, queueSettle, reduceMotion]);

  // Start on the middle copy, before the first paint.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTo({ left: count * cardStep(list), behavior: 'instant' });
  }, [count]);

  useEffect(() => () => clearTimeout(settleTimer.current), []);

  // Nothing moves by itself for people who ask for less motion.
  useEffect(() => {
    setReduceMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.4 });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (motion !== 'glide' || !autoplay || !list) return;

    // Kept here, because the browser may round what it stores in `scrollLeft`.
    let left = list.scrollLeft;
    let last = performance.now();
    let frame = requestAnimationFrame(function glide(now) {
      // A hidden tab gets no frames. Do not make up for the lost time in one jump.
      const elapsed = Math.min(now - last, 50);
      last = now;
      if (movingRef.current) {
        left = list.scrollLeft;
      } else {
        const loop = cardStep(list) * count;
        left += (GLIDE_SPEED * elapsed) / 1000;
        if (left >= loop * 2) left -= loop;
        list.scrollLeft = left;
      }
      frame = requestAnimationFrame(glide);
    });
    return () => cancelAnimationFrame(frame);
  }, [motion, autoplay, count]);

  // Restarts on every card change, so a manual move also gets its full time.
  useEffect(() => {
    if (motion !== 'step' || !autoplay) return;
    const timer = setTimeout(() => move(1), autoplayMs);
    return () => clearTimeout(timer);
  }, [motion, autoplay, index, autoplayMs, move]);

  const setTouch = (value: boolean) => {
    touchingRef.current = value;
    movingRef.current = true;
    setTouching(value);
    if (!value) queueSettle();
  };

  const controls = (
    <div className={cn('flex shrink-0 items-center gap-3', !header && 'mt-6 justify-end')}>
      {motion === 'step' && (
        <span
          aria-live={autoplay ? 'off' : 'polite'}
          className="mr-1 text-[13px] font-bold text-tm-body tabular-nums"
        >
          {index + 1} / {count}
        </span>
      )}
      <button type="button" aria-label="Previous" onClick={() => move(-1)} className={controlButton}>
        <ChevronLeft className="size-5" />
      </button>
      <button type="button" aria-label="Next" onClick={() => move(1)} className={controlButton}>
        <ChevronRight className="size-5" />
      </button>
    </div>
  );

  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label={label}
      className="min-w-0"
      // Mouse only: a tap also fires enter, and would hold the slider for good.
      onPointerEnter={e => e.pointerType === 'mouse' && setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      // Keyboard focus only: a clicked arrow keeps focus after the mouse leaves.
      onFocus={e => setFocused(e.target.matches(':focus-visible'))}
      onBlur={() => setFocused(false)}
      onTouchStart={() => setTouch(true)}
      onTouchEnd={() => setTouch(false)}
      onTouchCancel={() => setTouch(false)}
    >
      {header && (
        <div className="mb-7 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between sm:gap-10">
          {header}
          {controls}
        </div>
      )}
      <ul
        ref={listRef}
        onScroll={handleScroll}
        tabIndex={0}
        aria-label={label}
        className={cn(
          'relative flex gap-5 overflow-x-auto rounded-[12px] [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tm-green lg:gap-6 [&::-webkit-scrollbar]:hidden',
          motion === 'step' && 'snap-x snap-mandatory',
        )}
      >
        {Array.from({ length: COPIES }, (_, copy) =>
          items.map(item => (
            <li
              key={`${copy}-${getKey(item)}`}
              aria-hidden={copy !== 1 || undefined}
              className={cn('flex shrink-0 snap-start', itemClassName)}
            >
              {renderItem(item, copy === 1 ? 0 : -1)}
            </li>
          )),
        )}
      </ul>
      {!header && controls}
    </div>
  );
}
