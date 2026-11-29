import { CloudOff, Download, Leaf, Sprout, TrendingUp, Users } from 'lucide-react';
import { AppWalkthrough } from './AppWalkthrough';
import { IconTile, Section, SectionLead, SectionTitle } from './primitives';

const CAPABILITIES = [
  {
    icon: Sprout,
    title: 'Register anything you plant',
    body: 'Single trees, whole planting days as polygons, or 14 intervention types from fire patrol to fencing.',
  },
  {
    icon: CloudOff,
    title: 'Work with no signal',
    body: 'Fully offline on Android and iOS, with downloaded maps. Everything syncs when you are back in range.',
  },
  {
    icon: TrendingUp,
    title: 'Prove survival, not just planting',
    body: 'Permanent plots, remeasurement reminders and paired baselines turn counts into defensible rates.',
  },
  {
    icon: Leaf,
    title: 'Identify from 60,000+ species',
    body: 'A shared scientific species database, plus your own favourites with local names and photos.',
  },
  {
    icon: Users,
    title: 'Bring your whole team',
    body: 'Invite field staff, contractors, volunteers or an entire classroom, with roles for register, verify and read only.',
  },
  {
    icon: Download,
    title: 'Take the data anywhere',
    body: 'Raw GeoJSON and CSV exports with geometry intact, or pull records live through the public API.',
  },
];

export function WhatYouCanDo() {
  return (
    <Section id="capabilities" className="bg-white">
      <div className="mx-auto mb-9 max-w-[760px] text-center">
        <SectionTitle className="mb-3.5">What can you do with TreeMapper?</SectionTitle>
        <SectionLead>Six things it does that a spreadsheet and a camera roll cannot.</SectionLead>
      </div>

      <div className="mb-20 grid gap-px overflow-hidden rounded-[12px] border border-tm-rule bg-tm-rule sm:grid-cols-2 lg:grid-cols-3 lg:mb-28">
        {CAPABILITIES.map(({ icon: Icon, title, body }) => (
          <div key={title} className="bg-white p-[26px]">
            <IconTile className="mb-3.5">
              <Icon className="size-[21px] text-tm-ink" strokeWidth={2} />
            </IconTile>
            <h3 className="mb-[7px] text-[15px] font-extrabold text-tm-ink">{title}</h3>
            <p className="text-[13px] leading-[1.6] text-tm-body">{body}</p>
          </div>
        ))}
      </div>

      <div className="mb-10 max-w-[720px]">
        <SectionTitle className="mb-3.5">How does TreeMapper turn every planted tree into proof?</SectionTitle>
        <SectionLead>
          Map each tree in the field, even with no signal. Come back when TreeMapper reminds you to measure it again.
          Every visit adds up to survival rates, maps and reports you can share with funders.
        </SectionLead>
      </div>

      <AppWalkthrough />
    </Section>
  );
}
