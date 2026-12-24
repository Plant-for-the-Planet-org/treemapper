import { Section, SectionLead, SectionTitle } from './primitives';
import { StoryCard } from './stories/StoryCard';
import { StoryScroller } from './stories/StoryScroller';
import { VISIBLE_STORIES } from './stories/stories';

/** One big story, and all the others in a side column to scroll. Hidden as long as there is no story to show. */
export function Stories() {
  const [lead, ...others] = VISIBLE_STORIES;
  if (!lead) return null;

  return (
    <Section id="stories" className="border-t border-tm-line bg-linear-to-b from-white to-[#e1efd6]">
      <SectionTitle className="mb-3">Stories from teams using TreeMapper</SectionTitle>
      <SectionLead className="mb-8 max-w-[640px]">
        How teams use TreeMapper to record, check and share their trees.
      </SectionLead>
      <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
        <StoryCard story={lead} variant="lead" />
        {others.length > 0 && (
          // The big story sets the height, the column scrolls inside it.
          <div className="relative min-w-0">
            <StoryScroller stories={others} className="lg:absolute lg:inset-0" />
          </div>
        )}
      </div>
    </Section>
  );
}
