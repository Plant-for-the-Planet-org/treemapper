import Image from 'next/image';
import tmLogo from '@/assets/tmlogo.png';
import { cn } from '@/lib/utils';

/**
 * The project overview, drawn. It follows the real page (sidebar groups, the
 * four totals, the map), but with less on it, so it can be read at this size.
 * All data is made up. The real screen is on the dashboard's feature page.
 */
const SIDEBAR = [
  { group: 'Planning', items: ['Overview', 'Sites', 'Species', 'Team'] },
  { group: 'Field data', items: ['Interventions', 'Plots', 'Approvals', 'Forms'] },
  { group: 'Analyse', items: ['Data Explorer', 'Leaderboard'] },
];

const TOTALS = [
  { label: 'Trees planted', value: '8,640', trend: 'M0 22 L16 21 L32 19 L48 19 L64 12 L80 7 L96 3' },
  { label: 'Species planted', value: '22', trend: 'M0 21 L16 21 L32 16 L48 14 L64 9 L80 8 L96 5' },
  { label: 'Restoration area', value: '36 ha', trend: 'M0 23 L16 20 L32 20 L48 15 L64 13 L80 6 L96 4' },
  { label: 'Active contributors', value: '11', trend: 'M0 17 L16 19 L32 12 L48 14 L64 9 L80 11 L96 6' },
];

/** Common names, the way people in the field say them. */
const SPECIES = [
  { name: 'Big-leaf mahogany', trees: 2940 },
  { name: 'Spanish cedar', trees: 2250 },
  { name: 'Jabín', trees: 1810 },
  { name: 'Ramón', trees: 1090 },
];
const MOST_TREES = Math.max(...SPECIES.map(({ trees }) => trees));

const RECENT = [
  { title: '240 trees planted', meta: 'North field, 14 June', color: '#68b030' },
  { title: 'Fence repaired', meta: 'Pasture, 12 June', color: '#d98a4e' },
  { title: 'Plot 4 measured again', meta: 'River edge, 9 June', color: '#007a49' },
];

/** Single trees along the stream, by hand rather than on a grid. */
const TREES = [
  [262, 196], [281, 187], [297, 201], [316, 190], [334, 203], [352, 189], [371, 199], [274, 212], [309, 216], [345, 219],
] as const;

function OverviewMap() {
  return (
    <svg
      viewBox="0 0 600 360"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label="Drawn map of a project site with two planted areas, a monitoring plot, single trees, a stream and a road"
      className="block h-[260px] w-full sm:h-[320px] lg:h-full lg:min-h-[340px]"
    >
      <rect width="600" height="360" fill="#eef2e3" />
      {/* Height lines */}
      <g fill="none" stroke="#dbe3c8" strokeWidth="1.5">
        <path d="M-10 118C60 84 108 132 176 96S262 18 330 -10" />
        <path d="M-10 86C48 58 104 94 158 66S230 10 262 -10" />
        <path d="M-10 52C40 34 92 56 134 36S176 8 188 -10" />
        <path d="M610 262C548 246 512 292 452 282S392 340 380 370" />
        <path d="M610 296C560 282 532 318 484 312S436 350 428 370" />
      </g>
      {/* Forest that was there before */}
      <path d="M-10 214C36 204 58 232 92 238C130 246 138 282 122 306C108 330 74 326 62 370H-10Z" fill="#c4dba6" />
      <path d="M470 -10C466 22 492 40 520 48C552 58 566 88 610 84V-10Z" fill="#c4dba6" />
      <path d="M12 246C34 240 44 258 66 264C88 270 90 290 78 300C60 314 36 296 22 304" fill="none" stroke="#aeca8b" strokeWidth="7" strokeLinecap="round" />
      <path d="M512 8C520 24 542 24 556 34" fill="none" stroke="#aeca8b" strokeWidth="7" strokeLinecap="round" />
      {/* Stream and road */}
      <path d="M-10 172C60 160 96 196 160 188S250 236 320 240S440 218 490 178S566 150 610 156" fill="none" stroke="#bcd9e6" strokeWidth="11" />
      <path d="M418 370C410 310 446 262 440 206S396 96 418 -10" fill="none" stroke="#fff" strokeWidth="8" />
      {/* The site */}
      <path d="M136 62L262 34L398 60L404 170L392 268L262 302L150 268L118 164Z" fill="#007a49" fillOpacity=".05" stroke="#007a49" strokeWidth="2.5" strokeDasharray="9 6" strokeLinejoin="round" />
      {/* Two planted areas */}
      <path d="M156 84L252 62L278 116L238 164L150 148Z" fill="#68b030" fillOpacity=".45" stroke="#4f8d20" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M300 70L378 84L382 148L312 156L292 118Z" fill="#68b030" fillOpacity=".45" stroke="#4f8d20" strokeWidth="2.5" strokeLinejoin="round" />
      {/* Monitoring plot */}
      <circle cx="198" cy="246" r="23" fill="#fff" fillOpacity=".7" stroke="#007a49" strokeWidth="2.5" />
      <g fill="#007a49">
        <circle cx="190" cy="238" r="3.500" />
        <circle cx="205" cy="235" r="3.500" />
        <circle cx="208" cy="251" r="3.500" />
        <circle cx="193" cy="255" r="3.500" />
      </g>
      <g fill="#007a49" stroke="#fff" strokeWidth="2">
        {TREES.map(([x, y]) => (
          <circle key={x} cx={x} cy={y - 14} r="5" />
        ))}
      </g>
      <g fill="#333" fontSize="14" fontWeight="700" stroke="#eef2e3" strokeWidth="4" paintOrder="stroke" strokeLinejoin="round">
        <text x="172" y="118">North field</text>
        <text x="309" y="120">Pasture</text>
        <text x="230" y="272">Plot 4</text>
      </g>
    </svg>
  );
}

export function DashboardIllustration() {
  return (
    <figure className="overflow-hidden rounded-[12px] border border-tm-rule bg-white lg:grid lg:grid-cols-[196px_1fr]">
      <figcaption className="sr-only">
        Drawing of the project overview with example data: totals, a map of the site, the most planted species and the
        newest records.
      </figcaption>

      <div aria-hidden="true" className="hidden border-r border-tm-line bg-tm-cream px-3 py-5 lg:block">
        <div className="mb-5 flex items-center gap-2.5 px-2">
          <Image src={tmLogo} alt="" width={24} height={24} className="rounded-[6px]" />
          <span className="text-[15px] font-extrabold text-tm-ink">TreeMapper</span>
        </div>
        {SIDEBAR.map(({ group, items }) => (
          <div key={group} className="mb-4">
            <div className="px-2 pb-1 text-[13px] text-tm-body">{group}</div>
            {items.map(item => (
              <div
                key={item}
                className={cn(
                  'rounded-[7px] px-2 py-1.5 text-sm font-semibold',
                  item === 'Overview' ? 'bg-tm-edge text-tm-green' : 'text-tm-ink',
                )}
              >
                {item}
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="min-w-0">
        <div className="flex items-baseline justify-between gap-4 px-5 pt-5 pb-4">
          <span className="text-xl font-extrabold text-tm-ink">Example project</span>
          <span className="text-[13px] text-tm-body">Last 12 months</span>
        </div>

        <dl className="grid grid-cols-2 border-y border-tm-line md:grid-cols-4">
          {TOTALS.map(({ label, value, trend }, i) => (
            <div
              key={label}
              className={cn(
                'px-5 py-4',
                i % 2 === 1 && 'border-l border-tm-line',
                i > 1 && 'border-t border-tm-line md:border-t-0 md:border-l',
              )}
            >
              <dt className="text-[13px] text-tm-body">{label}</dt>
              <dd className="flex items-end justify-between gap-3">
                <span className="text-2xl font-extrabold tracking-[-.5px] text-tm-ink tabular-nums">{value}</span>
                <svg viewBox="-1 0 99 26" aria-hidden="true" className="hidden h-6 w-16 sm:block">
                  <path d={trend} fill="none" stroke="#007a49" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </dd>
            </div>
          ))}
        </dl>

        <div className="lg:grid lg:grid-cols-[1fr_264px]">
          <OverviewMap />
          <div className="border-t border-tm-line px-5 py-5 sm:grid sm:grid-cols-2 sm:gap-8 lg:block lg:border-t-0 lg:border-l">
            <div className="mb-6">
              <div className="mb-3 text-[15px] font-extrabold text-tm-ink">Most planted species</div>
              {SPECIES.map(({ name, trees }) => (
                <div key={name} className="mb-2.5">
                  <div className="mb-1 flex justify-between text-[13px] text-tm-ink">
                    <span>{name}</span>
                    <span className="tabular-nums">{trees.toLocaleString('en')}</span>
                  </div>
                  <div style={{ width: `${(trees / MOST_TREES) * 100}%` }} className="h-1.5 rounded-r-[3px] bg-tm-green" />
                </div>
              ))}
            </div>
            <div>
              <div className="mb-3 text-[15px] font-extrabold text-tm-ink">Newest records</div>
              {RECENT.map(({ title, meta, color }) => (
                <div key={title} className="mb-3 flex gap-2.5 last:mb-0">
                  <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: color }} />
                  <div className="leading-[1.4]">
                    <div className="text-sm font-bold text-tm-ink">{title}</div>
                    <div className="text-[13px] text-tm-body">{meta}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}
