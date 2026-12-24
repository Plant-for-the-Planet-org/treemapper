import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { LoopCarousel } from '../LoopCarousel';
import { featurePath, type FeatureSlug } from '../routes';
import { FEATURES, getFeature } from './features';
import type { Feature } from './types';

function FeatureCard({ feature, tabIndex }: { feature: Feature; tabIndex?: 0 | -1 }) {
  const { slug, title, blurb, linkLabel, Visual } = feature;

  return (
    // The link's ::after covers the card, so the picture is clickable too.
    <article className="group relative flex w-full flex-col">
      <Visual />
      <h3 className="mt-[18px] mb-1.5 text-xl leading-[1.3] font-extrabold text-tm-ink">{title}</h3>
      <p className="mb-3 text-base leading-[1.6] text-tm-body">{blurb}</p>
      <Link
        href={featurePath(slug)}
        tabIndex={tabIndex}
        className="mt-auto inline-flex items-center gap-1.5 self-start py-1 text-[15px] font-bold text-tm-green underline-offset-4 group-hover:underline after:absolute after:inset-0 after:rounded-[12px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-tm-green"
      >
        {linkLabel}
        <ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
      </Link>
    </article>
  );
}

/** Every feature, one card each, in a slider that never ends. */
export function FeatureSlider() {
  return (
    <LoopCarousel
      items={FEATURES}
      getKey={feature => feature.slug}
      renderItem={(feature, tabIndex) => <FeatureCard feature={feature} tabIndex={tabIndex} />}
      label="TreeMapper features"
      motion="glide"
      itemClassName="w-[84%] sm:w-[46%] lg:w-[29%]"
    />
  );
}

export function RelatedFeatures({ slugs }: { slugs: FeatureSlug[] }) {
  return (
    <div className="grid gap-9 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
      {slugs.map(slug => (
        <FeatureCard key={slug} feature={getFeature(slug)} />
      ))}
    </div>
  );
}
