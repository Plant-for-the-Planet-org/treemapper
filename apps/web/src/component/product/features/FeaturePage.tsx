'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { IconTile, Section, SectionTitle, ctaPrimary, ctaSecondary } from '../primitives';
import { ProductShell } from '../ProductShell';
import { PRODUCT_PAGE_PATH, type FeatureSlug } from '../routes';
import { useProductSignIn } from '../useProductSignIn';
import { FeatureCards } from './FeatureCards';
import { FEATURES } from './features';

/** Layout every feature page shares: intro with picture, its own sections, then the other features. */
export function FeaturePage({ slug, lead, children }: { slug: FeatureSlug; lead: string; children: React.ReactNode }) {
  const auth = useProductSignIn();
  const { title, Visual } = FEATURES.find(feature => feature.slug === slug)!;

  return (
    <ProductShell auth={auth} homePath={PRODUCT_PAGE_PATH}>
      <Section className="bg-tm-cream" innerClassName="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
        <div>
          <Link
            href={`${PRODUCT_PAGE_PATH}#capabilities`}
            className="mb-5 inline-flex items-center gap-1.5 text-sm font-bold text-tm-green underline-offset-4 hover:underline"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            All features
          </Link>
          <h1 className="mb-4 text-4xl leading-[1.05] font-extrabold tracking-[-1.2px] text-tm-ink sm:text-5xl">
            {title}
          </h1>
          <p className="mb-7 max-w-[520px] text-lg leading-[1.6] text-tm-body">{lead}</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={auth.openDashboard} className={ctaPrimary()}>
              Open the Dashboard
            </button>
            <a href="#download" className={ctaSecondary()}>
              Download the App
            </a>
          </div>
        </div>
        <Visual priority />
      </Section>

      {children}

      <Section className="border-t border-tm-line bg-white">
        <SectionTitle className="mb-8">More you can do with TreeMapper</SectionTitle>
        <FeatureCards exclude={slug} />
      </Section>
    </ProductShell>
  );
}

/** Numbered steps, in the order people do them. */
export function Steps({ steps }: { steps: { title: string; body: string }[] }) {
  return (
    <ol className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
      {steps.map(({ title, body }, i) => (
        <li key={title}>
          <span
            aria-hidden="true"
            className="mb-3.5 flex size-9 items-center justify-center rounded-full bg-tm-green text-[15px] font-extrabold text-white"
          >
            {i + 1}
          </span>
          <h3 className="mb-1.5 text-base font-extrabold text-tm-ink">{title}</h3>
          <p className="text-sm leading-[1.6] text-tm-body">{body}</p>
        </li>
      ))}
    </ol>
  );
}

export function InfoGrid({
  items,
}: {
  items: { icon: React.ComponentType<{ className?: string }>; title: string; body: string }[];
}) {
  return (
    <div className="grid gap-px overflow-hidden rounded-[12px] border border-tm-rule bg-tm-rule md:grid-cols-3">
      {items.map(({ icon: Icon, title, body }) => (
        <div key={title} className="bg-white p-[26px]">
          <IconTile className="mb-3.5">
            <Icon className="size-[21px] text-tm-ink" />
          </IconTile>
          <h3 className="mb-[7px] text-[15px] font-extrabold text-tm-ink">{title}</h3>
          <p className="text-sm leading-[1.6] text-tm-body">{body}</p>
        </div>
      ))}
    </div>
  );
}
