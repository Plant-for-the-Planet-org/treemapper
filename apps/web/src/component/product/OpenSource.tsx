'use client';

import { Section, ctaPrimarySm, ctaSecondarySm } from './primitives';
import { useGithubActivity } from './useGithubActivity';

const REPO = 'https://github.com/Plant-for-the-Planet-org/treemapper';
const SPONSOR_MAIL = 'mailto:treemapper@plant-for-the-planet.org?subject=Sponsor%20a%20TreeMapper%20feature';

/** A short banner on purpose. Giving to the foundation has its own section, `SupportBlock`. */
export function OpenSource() {
  const activity = useGithubActivity();

  return (
    <Section
      id="open-source"
      className="border-t border-tm-line bg-white md:py-12"
      innerClassName="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between lg:gap-14"
    >
      <div className="max-w-[660px]">
        <h2 className="mb-2 text-2xl leading-[1.2] font-extrabold tracking-[-.4px] text-pretty text-tm-ink">
          Need something TreeMapper cannot do yet?
        </h2>
        <p className="text-base leading-[1.6] text-tm-body">
          TreeMapper is open source. Build it yourself and send us your code, or sponsor a feature and we build it for
          you. Either way, everyone gets it.
        </p>
        {activity && (
          <p className="mt-3 text-[15px] text-tm-body">
            On GitHub now:{' '}
            <GithubLink href={`${REPO}/pulls?q=is%3Apr+is%3Amerged`}>
              {activity.mergedLastMonth} changes merged in the last 30 days
            </GithubLink>
            , <GithubLink href={`${REPO}/pulls`}>{activity.openPullRequests} in review</GithubLink>,{' '}
            <GithubLink href={`${REPO}/issues`}>{activity.openIssues} open issues</GithubLink>
          </p>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap gap-3">
        <a href={SPONSOR_MAIL} className={ctaPrimarySm()}>
          Sponsor a feature
        </a>
        <a href={REPO} target="_blank" rel="noopener noreferrer" className={ctaSecondarySm()}>
          Contribute on GitHub
        </a>
      </div>
    </Section>
  );
}

function GithubLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-bold text-tm-green underline-offset-4 hover:underline"
    >
      {children}
    </a>
  );
}
