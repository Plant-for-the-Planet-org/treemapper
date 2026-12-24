import { AppWalkthrough } from './AppWalkthrough';
import { FeatureSlider } from './features/FeatureCards';
import { Section, SectionLead, SectionTitle } from './primitives';

export function WhatYouCanDo() {
  return (
    <Section id="capabilities" className="bg-white">
      <SectionTitle className="mb-8">What can you do with TreeMapper?</SectionTitle>
      <div className="mb-20 lg:mb-28">
        <FeatureSlider />
      </div>

      <div className="mb-10 max-w-[720px]">
        <SectionTitle className="mb-3.5">How does TreeMapper turn every planted tree into proof?</SectionTitle>
        <SectionLead>
          Map each tree in the field, even with no signal. Come back later and measure it again. Every
          visit adds up to maps and reports you can share with funders.
        </SectionLead>
      </div>

      <AppWalkthrough />
    </Section>
  );
}
