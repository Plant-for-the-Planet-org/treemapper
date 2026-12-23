import { Check } from 'lucide-react';
import { Section, SectionLead, SectionTitle, ctaSecondarySm } from './primitives';

const BUILDER_POINTS = [
  {
    title: 'Any field type you need',
    body: 'Numbers with units, dropdowns, yes or no, dates, free text, photos and repeatable groups for sample trees.',
  },
  {
    title: 'Share by QR code',
    body: 'Field staff scan once and the form appears in their app, so a whole team collects the same fields the same way.',
  },
  {
    title: 'Required fields and validation',
    body: 'Mark what cannot be skipped and set sensible ranges, so bad measurements get caught in the field rather than in the analysis.',
  },
  {
    title: 'Custom fields export too',
    body: 'Everything you add appears in the dashboard and in your GeoJSON and CSV exports as normal properties.',
  },
];

function FormPreview() {
  const fields = [
    { kind: 'Field 1 · Number', label: 'Height', hint: 'cm', active: true },
    { kind: 'Field 2 · Dropdown', label: 'Vigour', hint: 'Good · Fair · Poor' },
    { kind: 'Field 3 · Yes or no', label: 'Browsing damage', hint: 'Required' },
  ];

  return (
    <div className="overflow-hidden rounded-[12px] border border-tm-rule bg-white shadow-[0_2px_8px_rgba(0,0,0,.06)]">
      <div className="flex items-center justify-between gap-3 border-b border-tm-line px-4 py-3.5">
        <span className="text-[13px] font-extrabold text-tm-ink">Additional Data · Seedling check</span>
        <span className="rounded-full bg-tm-edge px-2.5 py-[5px] text-[10px] font-extrabold whitespace-nowrap text-tm-green">
          Published
        </span>
      </div>
      <div className="flex flex-col gap-3 p-4">
        {fields.map(field => (
          <div key={field.label}>
            <div className="mb-[5px] text-[11px] font-extrabold text-tm-muted">{field.kind}</div>
            <div
              className={`flex justify-between rounded-[8px] px-3 py-[11px] text-[13px] font-semibold text-tm-body ${
                field.active ? 'border-[1.5px] border-tm-green' : 'border border-tm-rule'
              }`}
            >
              <span>{field.label}</span>
              <span className="text-tm-muted">{field.hint}</span>
            </div>
          </div>
        ))}
        <div className="rounded-[8px] border-[1.5px] border-dashed border-tm-edge px-3 py-[11px] text-center text-[13px] font-extrabold text-tm-green">
          Add another field
        </div>
      </div>
    </div>
  );
}

export function FormBuilder({ onOpenFormBuilder }: { onOpenFormBuilder: () => void }) {
  return (
    <Section className="bg-white">
      <div className="mb-9 max-w-[720px]">
        <SectionTitle className="mb-3.5">Can you build your own data collection forms?</SectionTitle>
        <SectionLead>
          Yes. The form builder lets you add exactly the fields your protocol needs, then share the form with your
          field team by QR code. No developer, no separate survey tool, and the answers land in the same dataset as the
          trees.
        </SectionLead>
      </div>

      <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_1fr]">
        <div>
          <div className="mb-6 flex flex-col gap-4">
            {BUILDER_POINTS.map(point => (
              <div key={point.title} className="flex items-start gap-3">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-tm-edge">
                  <Check className="size-3 text-tm-green" strokeWidth={3} />
                </span>
                <div>
                  <div className="mb-[3px] text-[15px] font-extrabold text-tm-ink">{point.title}</div>
                  <div className="text-sm leading-[1.6] text-tm-body">{point.body}</div>
                </div>
              </div>
            ))}
          </div>
          <button type="button" onClick={onOpenFormBuilder} className={ctaSecondarySm()}>
            Open the form builder
          </button>
        </div>

        <FormPreview />
      </div>
    </Section>
  );
}
