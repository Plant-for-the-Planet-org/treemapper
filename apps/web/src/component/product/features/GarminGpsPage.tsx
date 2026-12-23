'use client';

import { Section, SectionLead, SectionTitle } from '../primitives';
import { FeaturePage, Steps } from './FeaturePage';
import { SignalBars } from './visuals';

const STEPS = [
  {
    title: 'Get your Garmin ready',
    body: 'Pair it with your phone in the Garmin Connect app, and install TreeMapper GPS from the Connect IQ store.',
  },
  {
    title: 'Tap the Garmin button',
    body: 'You find it on the map in TreeMapper. It opens TreeMapper GPS on your device.',
  },
  {
    title: 'Watch the live position',
    body: 'Your Garmin sends a new position every second, together with how good the signal is.',
  },
  {
    title: 'Use this position',
    body: 'One tap puts the point on the map in TreeMapper. No numbers to copy by hand.',
  },
];

/** Same words and levels as the app (`qualityLabel` in apps/mobile/src/garmin/protocol.ts). */
const SIGNAL_LEVELS = [
  { level: 4, label: 'Excellent', body: 'Strong signal and good precision.' },
  { level: 3, label: 'Good', body: 'Good enough to record a tree.' },
  { level: 2, label: 'Poor', body: 'Weak signal. Move away from cover if you can.' },
  { level: 1, label: 'Stale', body: 'An old position, not a live one.' },
];

const WHERE = ['Single trees', 'Corners of a planting area', 'Corners of a site', 'Centre of a monitoring plot', 'Planned trees'];

export function GarminGpsPage() {
  return (
    <FeaturePage
      slug="garmin-gps"
      lead="Use the Garmin your team already trusts, and keep that position on the record. It sends its live position straight to TreeMapper on your phone."
    >
      <Section className="bg-white">
        <SectionTitle className="mb-8">How it works</SectionTitle>
        <Steps steps={STEPS} />
      </Section>

      <Section className="bg-tm-mist" innerClassName="grid items-start gap-10 lg:grid-cols-2 lg:gap-14">
        <div>
          <SectionTitle className="mb-3.5">You always see how good the signal is</SectionTitle>
          <SectionLead>
            Garmin rates its own signal, and TreeMapper shows that rating before you save. If it is weak, you get a
            warning, but the choice stays yours. Under thick trees, a weak point may be the best you get all day.
          </SectionLead>
        </div>
        <ul className="overflow-hidden rounded-[12px] border border-tm-rule bg-white">
          {SIGNAL_LEVELS.map(({ level, label, body }) => (
            <li key={label} className="flex items-center gap-4 border-t border-tm-line px-5 py-4 first:border-t-0">
              <SignalBars level={level} />
              <div>
                <div className="text-[15px] font-extrabold text-tm-ink">
                  {label} <span className="font-semibold text-tm-body">({level} of 4)</span>
                </div>
                <div className="text-sm leading-[1.6] text-tm-body">{body}</div>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section className="bg-white" innerClassName="grid gap-10 md:grid-cols-2 md:gap-14">
        <div>
          <SectionTitle className="mb-3.5">Where you can use it</SectionTitle>
          <SectionLead className="mb-4">On these maps in the app, on Android and iPhone:</SectionLead>
          <ul className="list-disc space-y-1.5 pl-5 text-base leading-[1.65] text-tm-body marker:text-tm-green">
            {WHERE.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div>
          <SectionTitle className="mb-3.5">What stays on the record</SectionTitle>
          <SectionLead>
            TreeMapper saves that the point came from a Garmin, the name of the device and the signal it had. So months
            later, your team still knows how each point was taken. These details are private and do not show in public.
          </SectionLead>
        </div>
        <p className="text-[13px] leading-[1.6] text-tm-body md:col-span-2">
          Works with Garmin devices that can run TreeMapper GPS from the Connect IQ store. Garmin, Garmin Connect and
          Connect IQ are trademarks of Garmin Ltd. or its subsidiaries.
        </p>
      </Section>
    </FeaturePage>
  );
}
