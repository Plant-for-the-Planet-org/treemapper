import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { CityArt, CommunityArt, CompanyArt, ResearchArt, RestorationArt, SchoolArt } from './AudienceArt';
import { Section, SectionLead, SectionTitle } from './primitives';
import { featurePath, type FeatureSlug } from './routes';

const AUDIENCES: { Art: () => React.JSX.Element; title: string; body: string; link: string; feature: FeatureSlug }[] = [
  {
    Art: RestorationArt,
    title: 'Restoration teams',
    body: 'Measure survival and growth in plots, and show funders numbers you can stand behind.',
    link: 'Monitoring plots',
    feature: 'monitoring-plots',
  },
  {
    Art: CompanyArt,
    title: 'Companies that fund trees',
    body: 'See a place, a date and a species behind the trees you pay for, not just a total.',
    link: 'Impact Page',
    feature: 'impact-page',
  },
  {
    Art: CityArt,
    title: 'Cities',
    body: 'Keep a list of street trees that stays current, and record care and removals on the spot.',
    link: 'Single trees',
    feature: 'single-trees',
  },
  {
    Art: ResearchArt,
    title: 'Researchers and students',
    body: 'Collect field data the same way every time, then export it for R, Python or Excel.',
    link: 'Data Explorer',
    feature: 'data-explorer',
  },
  {
    Art: SchoolArt,
    title: 'Schools',
    body: 'Give the whole class one simple form, and turn the schoolyard into a lesson with real data.',
    link: 'Custom forms',
    feature: 'custom-forms',
  },
  {
    Art: CommunityArt,
    title: 'Community groups',
    body: 'Run a planting day, keep one clean record, and show your neighbours what grew from it.',
    link: 'Team',
    feature: 'team',
  },
];

export function Audiences() {
  return (
    <Section className="border-t border-tm-line bg-white">
      <div className="mb-12 max-w-[680px]">
        <SectionTitle className="mb-3.5">Who is TreeMapper for?</SectionTitle>
        <SectionLead>
          Anyone who plants or looks after trees. The app is simple enough for a volunteer on their first day, and you
          can bring your whole team, class or research group into one project.
        </SectionLead>
      </div>

      <ul className="grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
        {AUDIENCES.map(({ Art, title, body, link, feature }) => (
          <li key={title}>
            <Art />
            <h3 className="mt-4 mb-1.5 text-xl font-extrabold text-tm-ink">{title}</h3>
            <p className="mb-2.5 text-base leading-[1.6] text-tm-body">{body}</p>
            <Link
              href={featurePath(feature)}
              className="inline-flex items-center gap-1.5 text-[15px] font-bold text-tm-green underline-offset-4 hover:underline"
            >
              {link}
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
