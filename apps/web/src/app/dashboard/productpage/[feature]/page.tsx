import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FeaturePage } from '@/component/product/features/FeaturePage';
import { getFeature } from '@/component/product/features/features';
import { FEATURE_SLUGS, type FeatureSlug } from '@/component/product/routes';

interface Props {
  params: Promise<{ feature: string }>;
}

const toSlug = (value: string) => FEATURE_SLUGS.find(slug => slug === value);

/** Anything else is a real 404. */
export const dynamicParams = false;

export function generateStaticParams(): { feature: FeatureSlug }[] {
  return FEATURE_SLUGS.map(feature => ({ feature }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = toSlug((await params).feature);
  if (!slug) return {};
  const { title, blurb } = getFeature(slug);
  return { title: `${title} | TreeMapper`, description: blurb };
}

export default async function FeaturePageRoute({ params }: Props) {
  const slug = toSlug((await params).feature);
  if (!slug) notFound();
  return <FeaturePage slug={slug} />;
}
