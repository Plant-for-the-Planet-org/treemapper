import { Section, SectionLead, SectionTitle } from '../../primitives';
import { SignalBars } from '../visuals';

/** Same words and levels as the app (`qualityLabel` in apps/mobile/src/garmin/protocol.ts). */
const SIGNAL_LEVELS = [
  { level: 4, label: 'Excellent', body: 'Strong signal and good precision.' },
  { level: 3, label: 'Good', body: 'Good enough to record a tree.' },
  { level: 2, label: 'Poor', body: 'Weak signal. Move away from cover if you can.' },
  { level: 1, label: 'Stale', body: 'An old position, not a live one.' },
];

const FIRST_TIME = [
  {
    phone: 'On Android',
    steps: [
      'Install Garmin Connect on the phone and sign in.',
      'Pair your Garmin in Garmin Connect.',
      'Install TreeMapper GPS on the Garmin, and turn on Bluetooth.',
      'Tap the Garmin button in TreeMapper.',
    ],
    note: 'Keep Garmin Connect on the phone. TreeMapper always reaches your Garmin through it.',
  },
  {
    phone: 'On iPhone',
    steps: [
      'Install TreeMapper GPS on the Garmin.',
      'Tap the Garmin button in TreeMapper, then “Choose device”. Garmin Connect opens.',
      'Pick your Garmin. You are sent back to TreeMapper.',
    ],
    note: 'You do this once. TreeMapper remembers your choice.',
  },
];

export function GarminGpsExtra() {
  return (
    <>
      <Section className="bg-white" innerClassName="grid items-start gap-10 lg:grid-cols-2 lg:gap-14">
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

      <Section className="bg-tm-mist">
        <SectionTitle className="mb-8">Connect your Garmin the first time</SectionTitle>
        <div className="grid gap-10 md:grid-cols-2 md:gap-14">
          {FIRST_TIME.map(({ phone, steps, note }) => (
            <div key={phone}>
              <h3 className="mb-3 text-xl font-extrabold text-tm-ink">{phone}</h3>
              <ol className="mb-4 list-decimal space-y-2 pl-5 text-base leading-[1.6] text-tm-body marker:font-bold marker:text-tm-green">
                {steps.map(step => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <p className="text-[15px] leading-[1.6] text-tm-ink">{note}</p>
            </div>
          ))}
        </div>
        <p className="mt-10 text-[13px] leading-[1.6] text-tm-body">
          Garmin, Garmin Connect and Connect IQ are trademarks of Garmin Ltd. or its subsidiaries.
        </p>
      </Section>
    </>
  );
}
