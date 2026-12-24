import Link from 'next/link';
import { cn } from '@/lib/utils';
import { storyPath } from '../routes';
import { StoryPhoto } from './StoryPhoto';
import type { Story } from './stories';

/** `lead` is the big story of the section, `side` one of the smaller ones next to it. */
export function StoryCard({
  story: { slug, topic, country, title, summary, photo },
  variant,
}: {
  story: Story;
  variant: 'lead' | 'side';
}) {
  const lead = variant === 'lead';

  return (
    <article className="group relative">
      <div className={cn('relative overflow-hidden rounded-[6px]', lead ? 'mb-5 aspect-[4/3]' : 'mb-3.5 aspect-[14/5]')}>
        <StoryPhoto photo={photo} sizes={lead ? '(min-width: 1024px) 660px, 100vw' : '(min-width: 1024px) 440px, 300px'} />
      </div>
      <p className={cn('font-semibold text-tm-green', lead ? 'mb-1.5 text-[15px]' : 'mb-1 text-sm')}>
        {topic} · {country}
      </p>
      <h3
        className={cn(
          'font-extrabold text-pretty text-tm-ink',
          lead ? 'mb-2 text-2xl leading-[1.2] tracking-[-.5px] sm:text-[28px]' : 'mb-1.5 text-lg leading-[1.3]',
        )}
      >
        {/* The link covers the whole card. */}
        <Link
          href={storyPath(slug)}
          className="after:absolute after:inset-0 after:rounded-[6px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-tm-green"
        >
          {title}
        </Link>
      </h3>
      <p className={cn('text-pretty text-tm-body', lead ? 'mb-3 text-base leading-[1.6]' : 'mb-2 text-[15px] leading-[1.5]')}>
        {summary}
      </p>
      <span
        aria-hidden="true"
        className={cn('font-bold text-tm-green underline-offset-4 group-hover:underline', lead ? 'text-base' : 'text-[15px]')}
      >
        Read the story →
      </span>
    </article>
  );
}
