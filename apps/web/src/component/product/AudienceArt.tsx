/**
 * Small drawings for the "who is it for" section. One set, one hand: the page's
 * own colours, flat shapes, the same ground line, and a bit of TreeMapper in
 * each. 160x104 units.
 */
const GREEN = '#007a49';
const LIME = '#68b030';
const LEAF = '#a9d07f';
const PAPER = '#fff';
const INK = '#333';
const WOOD = '#8a6a4b';
const CLAY = '#d98a4e';
const SKY = '#cfe3ee';

function Art({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 160 104" aria-hidden="true" className="h-[104px] w-[160px]">
      {children}
      <path d="M4 96H156" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function Tree({ x, height, crown = GREEN }: { x: number; height: number; crown?: string }) {
  const r = height * 0.32;
  return (
    <>
      <path d={`M${x} 95V${96 - height * 0.62}`} stroke={WOOD} strokeWidth="4" strokeLinecap="round" />
      <ellipse cx={x} cy={96 - height + r} rx={r * 0.86} ry={r * 1.08} fill={crown} />
    </>
  );
}

function Seedling({ x, y = 95 }: { x: number; y?: number }) {
  return (
    <>
      <path d={`M${x} ${y}V${y - 17}`} stroke={GREEN} strokeWidth="2.5" strokeLinecap="round" />
      <path d={`M${x} ${y - 10}C${x - 11} ${y - 10} ${x - 13} ${y - 18} ${x - 13} ${y - 22}C${x - 5} ${y - 22} ${x} ${y - 18} ${x} ${y - 10}Z`} fill={LIME} />
      <path d={`M${x} ${y - 14}C${x + 10} ${y - 14} ${x + 12} ${y - 22} ${x + 12} ${y - 27}C${x + 4} ${y - 27} ${x} ${y - 22} ${x} ${y - 14}Z`} fill={GREEN} />
    </>
  );
}

/** Old and young trees inside a marked plot. */
export function RestorationArt() {
  return (
    <Art>
      <Tree x={34} height={82} />
      <Tree x={66} height={60} crown={LIME} />
      <Seedling x={96} />
      <Seedling x={122} />
      <path d="M14 94V74M146 94V74" stroke={CLAY} strokeWidth="4" strokeLinecap="round" />
      <path d="M14 80H146" stroke={CLAY} strokeWidth="2" strokeDasharray="5 5" />
    </Art>
  );
}

/** A tree record, next to the tree it is about. */
export function CompanyArt() {
  return (
    <Art>
      <Tree x={36} height={76} />
      <rect x="72" y="18" width="70" height="66" rx="5" fill={PAPER} stroke={INK} strokeWidth="2.5" />
      <rect x="80" y="26" width="24" height="24" rx="2" fill={SKY} />
      <path d="M92 47V38M92 41c-5 0-6-4-6-6 4 0 6 2 6 6ZM92 39c5 0 6-4 6-6-4 0-6 2-6 6Z" fill={GREEN} stroke={GREEN} strokeWidth="1.4" />
      <path d="M112 31H134M112 40H128M80 60H134M80 70H116" stroke="#b9c2bd" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="134" cy="78" r="11" fill={GREEN} />
      <path d="M128.500 78.500L132.500 82.500L139.500 74.500" fill="none" stroke={PAPER} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </Art>
  );
}

/** Street trees in front of houses. */
export function CityArt() {
  return (
    <Art>
      <path d="M12 95V34H46V95Z" fill={SKY} />
      <path d="M46 95V52L66 38L86 52V95Z" fill="#f0d9c4" />
      <path d="M42 53L66 36L90 53" fill="none" stroke={CLAY} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 44h7v9h-7zM32 44h7v9h-7zM20 62h7v9h-7zM32 62h7v9h-7zM20 80h7v9h-7zM32 80h7v9h-7zM61 60h10v12H61z" fill={PAPER} />
      <Tree x={108} height={62} />
      <Tree x={140} height={48} crown={LIME} />
      <path d="M100 95V88H116V95M132 95V88H148V95" fill="none" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
    </Art>
  );
}

/** A caliper around a trunk. */
export function ResearchArt() {
  return (
    <Art>
      <path d="M40 95C46 72 46 40 42 6H78C74 40 74 72 80 95Z" fill={WOOD} />
      <path d="M52 22C54 40 53 58 51 78M66 14C64 34 66 56 68 84" fill="none" stroke="#6f5439" strokeWidth="2" strokeLinecap="round" />
      <path d="M30 44V62M30 53H138" stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M30 36V64" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      <path d="M88 36V64" stroke={GREEN} strokeWidth="6" strokeLinecap="round" />
      <path d="M98 53v-6M106 53v-9M114 53v-6M122 53v-9M130 53v-6" stroke={INK} strokeWidth="2" />
      <Seedling x={118} />
    </Art>
  );
}

/** A plant pot on a school desk, with a book. */
export function SchoolArt() {
  return (
    <Art>
      <rect x="14" y="8" width="88" height="48" rx="3" fill={GREEN} />
      <path d="M26 44C36 44 38 26 50 26S66 36 78 20" fill="none" stroke={PAPER} strokeWidth="2.5" strokeLinecap="round" />
      <path d="M26 18v28h64" fill="none" stroke={LEAF} strokeWidth="2" strokeLinecap="round" />
      <path d="M22 72H146M32 74V95M136 74V95" stroke={WOOD} strokeWidth="5" strokeLinecap="round" />
      <path d="M38 69V62C46 58 54 59 60 63C66 59 74 58 82 62V69Z" fill={PAPER} stroke={INK} strokeWidth="2.200" strokeLinejoin="round" />
      <Seedling x={118} y={54} />
      <path d="M107 53H129L126 70H110Z" fill={CLAY} />
    </Art>
  );
}

/** Three people around a new tree. */
export function CommunityArt() {
  return (
    <Art>
      <Person x={30} skin="#8d5a3b" shirt={CLAY} />
      <Person x={58} skin="#d9a079" shirt={GREEN} small />
      <Person x={132} skin="#a86f4a" shirt="#5b8fae" />
      <Seedling x={94} />
      <path d="M78 95C82 86 106 86 110 95Z" fill={WOOD} />
      <path d="M112 95L118 52" stroke={INK} strokeWidth="3" strokeLinecap="round" />
    </Art>
  );
}

function Person({ x, skin, shirt, small }: { x: number; skin: string; shirt: string; small?: boolean }) {
  const top = small ? 46 : 28;
  return (
    <>
      <path d={`M${x - 5} 94V${top + 40}M${x + 5} 94V${top + 40}`} stroke={INK} strokeWidth="6" strokeLinecap="round" />
      <path d={`M${x - 11} ${top + 44}V${top + 24}C${x - 11} ${top + 13} ${x + 11} ${top + 13} ${x + 11} ${top + 24}V${top + 44}Z`} fill={shirt} />
      <circle cx={x} cy={top + 7} r="8.500" fill={skin} />
    </>
  );
}
