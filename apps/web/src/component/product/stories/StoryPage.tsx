'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Section } from '../primitives';
import { ProductShell } from '../ProductShell';
import { PRODUCT_PAGE_PATH } from '../routes';
import { useProductSignIn } from '../useProductSignIn';
import { StoryPhoto } from './StoryPhoto';
import { StoryScroller } from './StoryScroller';
import { RECORDS_READ_ON, VISIBLE_STORIES, getStory } from './stories';

const PHOTO_SIZES = '(min-width: 1024px) 700px, 100vw';

export function StoryPage({ slug }: { slug: string }) {
  const auth = useProductSignIn();
  const { status, team, topic, country, title, summary, photo, sections, projectUrl, toConfirm } = getStory(slug)!;
  const others = VISIBLE_STORIES.filter(story => story.slug !== slug);

  return (
    <ProductShell auth={auth} homePath={PRODUCT_PAGE_PATH}>
      <Section className="bg-white" innerClassName="grid gap-14 lg:grid-cols-[minmax(0,700px)_minmax(0,1fr)] lg:gap-16">
        <div className="min-w-0">
          <Link
            href={`${PRODUCT_PAGE_PATH}#stories`}
            className="mb-6 inline-flex items-center gap-1.5 text-sm font-bold text-tm-green underline-offset-4 hover:underline"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to TreeMapper
          </Link>
          <article>
            <p className="mb-2 text-[15px] font-semibold text-tm-green">
              {topic} · {country}
            </p>
            <h1 className="mb-4 text-3xl leading-[1.12] font-extrabold tracking-[-1px] text-pretty text-tm-ink sm:text-[42px]">
              {title}
            </h1>
            <p className="text-xl leading-[1.55] text-pretty text-tm-body">{summary}</p>
            {!`${title} ${summary}`.includes(team) && (
              <p className="mt-3 text-[15px] text-tm-body">
                Team: <span className="font-semibold text-tm-ink">{team}</span>
              </p>
            )}
            <div className="relative mt-8 mb-10 aspect-[3/2] overflow-hidden rounded-[6px]">
              <StoryPhoto photo={photo} sizes={PHOTO_SIZES} priority />
            </div>

            {sections.map(({ heading, paragraphs, photo: sectionPhoto }) => (
              <section key={heading} className="mb-9">
                <h2 className="mb-3 text-2xl leading-[1.25] font-extrabold tracking-[-.4px] text-tm-ink">{heading}</h2>
                {paragraphs.map(paragraph => (
                  <p key={paragraph} className="mb-4 text-lg leading-[1.7] text-tm-body">
                    {paragraph}
                  </p>
                ))}
                {sectionPhoto && (
                  <div className="relative mt-7 aspect-[3/2] overflow-hidden rounded-[6px]">
                    <StoryPhoto photo={sectionPhoto} sizes={PHOTO_SIZES} />
                  </div>
                )}
              </section>
            ))}

            {projectUrl && (
              <p className="border-t border-tm-line pt-5 text-[15px] leading-[1.6] text-tm-body">
                TreeMapper records as of {RECORDS_READ_ON}.{' '}
                <a
                  href={projectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-tm-green underline-offset-4 hover:underline"
                >
                  See the project and its map
                </a>
              </p>
            )}
          </article>

          {status === 'draft' && toConfirm && (
            <aside className="mt-10 rounded-[12px] border border-dashed border-tm-muted p-6">
              <h2 className="mb-1.5 text-lg font-extrabold text-tm-ink">Draft, not approved yet</h2>
              <p className="mb-4 text-[15px] leading-[1.6] text-tm-body">
                This story shows only in the preview. It stays hidden when the product page goes public, until it is
                marked as published. Still open:
              </p>
              <ul className="list-disc space-y-1.5 pl-5 text-[15px] leading-[1.6] text-tm-body">
                {toConfirm.map(item => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </aside>
          )}
        </div>

        {others.length > 0 && (
          <aside className="min-w-0 lg:sticky lg:top-8 lg:flex lg:h-[calc(100vh-64px)] lg:flex-col lg:self-start">
            <h2 className="mb-5 text-xl font-extrabold text-tm-ink">More stories</h2>
            <StoryScroller stories={others} className="lg:min-h-0 lg:flex-1" />
          </aside>
        )}
      </Section>
    </ProductShell>
  );
}
