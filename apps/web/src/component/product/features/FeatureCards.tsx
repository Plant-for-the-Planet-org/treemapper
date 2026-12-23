import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { featurePath, type FeatureSlug } from '../routes';
import { FEATURES } from './features';

/** One card per feature. `exclude` drops the page the visitor is already on. */
export function FeatureCards({ exclude, className }: { exclude?: FeatureSlug; className?: string }) {
  const features = FEATURES.filter(feature => feature.slug !== exclude);

  return (
    <div className={cn('grid gap-9 lg:gap-6', exclude ? 'md:grid-cols-2' : 'lg:grid-cols-3', className)}>
      {features.map(({ slug, title, blurb, linkLabel, Visual }) => (
        // The link's ::after covers the card, so the photo is clickable too.
        <article key={slug} className="group relative flex max-w-[560px] flex-col">
          <Visual />
          <h3 className="mt-[18px] mb-1.5 text-xl leading-[1.3] font-extrabold text-tm-ink">{title}</h3>
          <p className="mb-3 text-base leading-[1.6] text-tm-body">{blurb}</p>
          <Link
            href={featurePath(slug)}
            className="mt-auto inline-flex items-center gap-1.5 self-start py-1 text-[15px] font-bold text-tm-green underline-offset-4 group-hover:underline after:absolute after:inset-0 after:rounded-[12px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-tm-green"
          >
            {linkLabel}
            <ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </article>
      ))}
    </div>
  );
}
