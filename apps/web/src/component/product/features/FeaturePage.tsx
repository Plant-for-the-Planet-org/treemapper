'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DashboardButton } from '../DashboardButton';
import { Section, SectionLead, SectionTitle, ctaPrimary, ctaSecondary } from '../primitives';
import { ProductShell } from '../ProductShell';
import { PRODUCT_PAGE_PATH, type FeatureSlug } from '../routes';
import { useProductSignIn } from '../useProductSignIn';
import { DataTable } from './DataTable';
import { RelatedFeatures } from './FeatureCards';
import { getFeature } from './features';
import type { Point } from './types';

/** The page behind each card in the slider. The words live in `content/`. */
export function FeaturePage({ slug }: { slug: FeatureSlug }) {
  const auth = useProductSignIn();
  const { title, note, lead, Visual, what, steps, Extra, record, tables, whenToUse, before, where, why, questions, related } =
    getFeature(slug);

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
            <DashboardButton onClick={auth.openDashboard} label="Open the Dashboard" className={ctaPrimary()} />
            <a href="#download" className={ctaSecondary()}>
              Download the App
            </a>
          </div>
          {note && <p className="mt-4 text-sm font-semibold text-tm-body">{note}</p>}
        </div>
        <Visual priority />
      </Section>

      <Section className="bg-white" innerClassName="grid gap-5 lg:grid-cols-[1fr_1.4fr] lg:gap-14">
        <SectionTitle>{what.title}</SectionTitle>
        <div className="space-y-4">
          {what.body.map(paragraph => (
            <p key={paragraph} className="text-lg leading-[1.65] text-tm-body">
              {paragraph}
            </p>
          ))}
        </div>
      </Section>

      <Section className="bg-tm-mist">
        <SectionTitle className="mb-8">How it works</SectionTitle>
        <Steps steps={steps} />
      </Section>

      {Extra && <Extra />}

      <Section className="border-t border-tm-line bg-white">
        <SectionTitle className={record.intro ? 'mb-3.5' : 'mb-8'}>{record.title}</SectionTitle>
        {record.intro && <SectionLead className="mb-8 max-w-[640px]">{record.intro}</SectionLead>}
        <Points points={record.items} />
      </Section>

      {tables?.map(table => (
        <Section key={table.title} className="border-t border-tm-line bg-tm-cream">
          <SectionTitle className="mb-3.5">{table.title}</SectionTitle>
          {table.intro && <SectionLead className="mb-3 max-w-[680px]">{table.intro}</SectionLead>}
          <DataTable {...table} />
        </Section>
      ))}

      <Section className="border-t border-tm-line bg-white" innerClassName="grid gap-12 md:grid-cols-2 md:gap-14">
        <BulletList title="When to use it" items={whenToUse} />
        <BulletList title="Before you start" items={before} />
        <div>
          <h2 className="mb-2.5 text-2xl font-extrabold tracking-[-.4px] text-tm-ink">In the app</h2>
          <SectionLead>{where.app}</SectionLead>
        </div>
        <div>
          <h2 className="mb-2.5 text-2xl font-extrabold tracking-[-.4px] text-tm-ink">On the dashboard</h2>
          <SectionLead>{where.dashboard}</SectionLead>
        </div>
      </Section>

      <Section className="bg-tm-mist">
        <SectionTitle className="mb-3.5">Why it matters</SectionTitle>
        <SectionLead className="mb-8 max-w-[640px]">{why.intro}</SectionLead>
        <Points points={why.points} />
      </Section>

      <Section className="bg-white" innerClassName="grid gap-8 lg:grid-cols-[1fr_1.9fr] lg:gap-14">
        <SectionTitle>Questions</SectionTitle>
        <dl>
          {questions.map(({ q, a }) => (
            <div key={q} className="border-t border-tm-rule py-5 first:border-t-0 first:pt-0 lg:first:pt-1.5">
              <dt className="mb-1.5 text-lg font-extrabold text-tm-ink">{q}</dt>
              <dd className="text-base leading-[1.65] text-tm-body">{a}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section className="border-t border-tm-line bg-tm-cream">
        <SectionTitle className="mb-8">Goes well with</SectionTitle>
        <RelatedFeatures slugs={related} />
      </Section>
    </ProductShell>
  );
}

/** Numbered steps, in the order people do them. */
function Steps({ steps }: { steps: Point[] }) {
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
          <h3 className="mb-1.5 text-lg font-extrabold text-tm-ink">{title}</h3>
          <p className="text-[15px] leading-[1.6] text-tm-body">{body}</p>
        </li>
      ))}
    </ol>
  );
}

function Points({ points }: { points: Point[] }) {
  return (
    <dl className={cn('grid gap-x-8 gap-y-7 sm:grid-cols-2', points.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
      {points.map(({ title, body }) => (
        <div key={title} className="border-t border-tm-green/30 pt-4">
          <dt className="mb-1.5 text-lg font-extrabold text-tm-ink">{title}</dt>
          <dd className="text-[15px] leading-[1.6] text-tm-body">{body}</dd>
        </div>
      ))}
    </dl>
  );
}

function BulletList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h2 className="mb-3.5 text-2xl font-extrabold tracking-[-.4px] text-tm-ink">{title}</h2>
      <ul className="list-disc space-y-2 pl-5 text-base leading-[1.6] text-tm-body marker:text-tm-green">
        {items.map(item => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
