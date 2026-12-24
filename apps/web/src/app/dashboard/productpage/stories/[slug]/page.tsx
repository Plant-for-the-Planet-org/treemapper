import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { StoryPage } from '@/component/product/stories/StoryPage';
import { VISIBLE_STORIES, getStory } from '@/component/product/stories/stories';

interface Props {
  params: Promise<{ slug: string }>;
}

/** Anything else is a real 404. */
export const dynamicParams = false;

export function generateStaticParams() {
  return VISIBLE_STORIES.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const story = getStory((await params).slug);
  return story ? { title: `${story.title} | TreeMapper`, description: story.summary } : {};
}

export default async function StoryPageRoute({ params }: Props) {
  const { slug } = await params;
  // A draft counts as missing once the page is public.
  if (!getStory(slug)) notFound();
  return <StoryPage slug={slug} />;
}
