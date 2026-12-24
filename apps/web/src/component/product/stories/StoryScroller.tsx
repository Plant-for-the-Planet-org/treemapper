'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { StoryCard } from './StoryCard';
import type { Story } from './stories';

const FADE = '64px';

/**
 * The side column of stories. On wide screens it fills its parent's height and
 * scrolls up and down, on small ones it is a row to swipe. Stories fade out at
 * the edge where there is more to see.
 */
export function StoryScroller({ stories, className }: { stories: Story[]; className?: string }) {
  const listRef = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ before: false, after: true });

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const update = () => {
      const vertical = list.scrollHeight - list.clientHeight > 1;
      const position = vertical ? list.scrollTop : list.scrollLeft;
      const end = vertical ? list.scrollHeight - list.clientHeight : list.scrollWidth - list.clientWidth;
      const before = position > 4;
      const after = position < end - 4;
      setMore(now => (now.before === before && now.after === after ? now : { before, after }));
    };
    update();
    list.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(list);
    return () => {
      list.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, []);

  return (
    <ul
      ref={listRef}
      aria-label="More stories"
      style={
        { '--before': more.before ? FADE : '0px', '--after': more.after ? FADE : '0px' } as React.CSSProperties
      }
      className={cn(
        'flex snap-x gap-5 overflow-x-auto pb-4 [scrollbar-width:thin]',
        'lg:block lg:snap-none lg:overflow-x-hidden lg:overflow-y-auto lg:pr-5 lg:pb-0 lg:scroll-py-16',
        'lg:[mask-image:linear-gradient(to_bottom,transparent,black_var(--before),black_calc(100%-var(--after)),transparent)]',
        // Always visible, so it is clear that the column scrolls.
        'lg:[scrollbar-width:auto] lg:[&::-webkit-scrollbar]:w-1.5 lg:[&::-webkit-scrollbar-thumb]:rounded-full lg:[&::-webkit-scrollbar-thumb]:bg-tm-green/35',
        className,
      )}
    >
      {stories.map(story => (
        <li
          key={story.slug}
          className="w-[280px] shrink-0 snap-start sm:w-[320px] lg:w-auto lg:border-b lg:border-tm-rule lg:py-6 lg:first:pt-0 lg:last:border-b-0 lg:last:pb-0"
        >
          <StoryCard story={story} variant="side" />
        </li>
      ))}
    </ul>
  );
}
