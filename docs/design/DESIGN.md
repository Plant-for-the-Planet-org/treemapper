# TreeMapper design guide

Read this before you change anything a user sees, on web (`apps/web`) or mobile (`apps/mobile`).
It is short on purpose. Every rule has a reason. If a rule blocks you, do not work around it:
propose the change here first, in the same PR, and say why.

- **Tokens:** `tokens/tokens.json` is the one source of truth. Each token says why it exists and where it must not be used.
- **Parts:** `components/*.md`, one spec per part.
- **Photos:** `imagery/IMAGERY.md`.
- **Migration:** `MIGRATION.md`, how today's app colors map to the tokens.
- **See it:** run `node docs/design/tokens/build.mjs`, serve the repo root (`python3 -m http.server`), open `/docs/design/preview/index.html`. The preview reads the app's own icon files, so serve from the root.

Status: v0.1, draft. Built from the team canvas v0.3 (reviewed 18 Dec 2026) and the
Plant-for-the-Planet styleguide. Open items are at the end.

## Who we design for

Field workers and planters recording trees, often in strong sun, with gloves, on an old phone,
with no signal. Project managers on a laptop checking what came in. The field worker comes first.

## Principles

1. **The field is the hero.** Real photos of real sites carry the feeling. The interface stays quiet so the land can speak.
2. **Show the actual place.** Use the project's own photos and its own map. A real, imperfect photo beats a perfect generic one.
3. **Map first.** Data lives on the map. Controls float over it and never cover more than they must.
4. **One green, for action.** Planet Green marks what you can do. It is never decoration, never a background wash.
5. **One main action per screen.** The next step is always obvious. Everything else is quieter.
6. **Icons over words for status.** In lists and cards, review status and sync are icons with distinct shapes, never color alone. Words appear in the detail view and labels.
7. **Built for sun, gloves and no signal.** Large targets, high contrast, and offline is a normal state, not an error.
8. **Web for admins, mobile for the field.** Web can show a lot: list, map, details and stats on one screen. Mobile shows only what the person in the field needs right now. When in doubt on mobile, leave it out.
9. **Always show where you are.** Project and site are visible on every map screen, and one tap changes them.

## Hard rules

| Rule | Why | Wrong | Right |
|---|---|---|---|
| Use role tokens, never raw hex or `base.*` | Values change in one place; dark mode stays possible | `color: '#007A49'` | `color.action.primary` |
| Planet Green only for actions, active states, focus, synced | Green must mean "you can act" | Green section titles, green card fills | Deep Green or Core Text for titles |
| One primary (filled) button per screen | Clear order of importance | Two green buttons side by side | One filled, one outline or text |
| Buttons are pills, 48 tall minimum | Brand style; gloved fingers | 36px square buttons | `radius.pill`, `size.target` |
| Status and sync are icons in lists; word pills only in detail views | Color alone fails in sun and for color blindness; sync is checked at a glance | A green dot; a "Synced" pill on every card | "In review" pill; cloud check, cloud upload with ring, cloud off, cloud alert |
| Text is sentence case | Uppercase tracked labels read as generic and are harder to read | `INCOMPLETE`, `BUTTONS` | "Incomplete", "Buttons" |
| One text color: `text.primary`, smallest 13px | Gray text is hard to read in sun; hierarchy comes from size and weight, not gray | Meta, labels or helper text in gray | Meta in `body` 13px, `text.primary` |
| Solid colors only | Gradients and glows date fast and fight photos | Gradient header, glowing button | Flat surface, flat scrim |
| Text on a photo sits on `surface.scrim` | Photos change; contrast must not | White text straight on a sky | Flat 45% black scrim, white text |
| One icon set, one weight | Mixed sets look assembled | Outline + filled + emoji mixed | Lucide, 2px, color from tokens (proposed for mobile, see Icons) |
| Rounded on web and mobile: cards 16, small parts 8, buttons and chips pill | One family of shapes across both apps | Square shadcn default (radius 0) | `radius.lg`, `radius.sm`, `radius.pill` |
| Maps are real maps | A photo or drawing as a map misleads | Drone photo behind map controls | MapLibre with satellite or street tiles |
| Real photos only | Trust: this is real restoration | Stock, AI images, illustrations as photos | Project photos with credit |

## Do not ship

These make a screen look generated, not designed. Remove them on sight.

- Gradients, glows, glass blur, colored shadows.
- Uppercase letter-spaced labels and small "eyebrow" lines above a title.
- Decorative badges ("New", sparkles), emoji as icons or labels.
- Pulsing, looping or bouncing motion. Motion is 220ms or less, one curve.
- Cards inside cards, or a card around every section.
- Icon tiles that only decorate. An icon earns its place by telling the type apart.
- A new gray, a new green or a new radius. There are five grays and four greens; use them or propose a token.
- Stock or AI-made images, and illustrations standing in for real places.
- Shimmer placeholders for photos. Offline shows a plain surface with the site name.

## Tokens

Names are by role, so components never know the hex value.

- **Surfaces:** `surface.canvas` (page), `surface.raised` (cards, sheets, bars), `surface.sunken`, `surface.selected`, `surface.disabled`, `surface.scrim`.
- **Text:** `text.primary` for all text people read (body, labels, meta, headings), `text.disabled`, `text.on-action`, `text.action`, `text.error`. `icon.inactive` for icons that are not active.
- **Action:** `action.primary`, `action.primary-pressed`.
- **Status:** `status.{synced|pending|incomplete|failed}-{bg|text}`.
- **Meta lines** use a 14px icon before each part (capture type, species, date) instead of dots.
- **Type:** `heading` 26/34, `section` 17/24, `card-heading` 15/20, `body-lg` 15/22, `body` 13/18, `label` 12/16, `button` 17/24, `display` 40/48 (web hero only). Open Sans, weights 400 and 600, 700 for display only.
- **Space:** 4, 8, 12, 16, 24, 32, 56. Mobile side margin 16, web 32.
- **Radius:** `sm` 8, `lg` 16, `pill`.
- **Size:** tap target 48, map button 44, Add button 56, reference phone 390.

The build checks contrast: `node docs/design/tokens/build.mjs` fails if a promised text pair drops below WCAG AA.

## Platforms

**Web** (`apps/web`) is for admins and project managers. Keep shadcn/ui (`src/components/ui`) and its structure: sidebar with project switcher, top bar with breadcrumb, list on the left and the selected record on the right (mail-style), map and stats beside it. Dense is fine. Change only the finish:
- Colors from this guide, not the current theme (`--primary` #008236 and zinc grays today). Set the shadcn variables in `src/app/globals.css` to the tokens: `--primary` = `action.primary`, `--foreground` = `text.primary`, `--border` = `border.subtle`, `--sidebar` = `surface.sunken`, `--accent` = `surface.selected`.
- Rounded: set `--radius` to 16px (cards); inputs 8, buttons and badges pill.
- Font stays Inter for now (the shadcn default). Moving web to Open Sans is open.
- Status as a word (badge or dot plus word), never color alone.
Do not make new base parts. Do not change a page's structure to follow this guide; change its tokens.

**Mobile** (`apps/mobile`) is for field workers. One task per screen, big targets, as little text as possible. Map home: menu, project and site, filter in the top row; sync status under it; satellite and location buttons on the right; Map, Interventions, Plots and Add in the bottom bar. Colors live in `src/utils/constants/colors.ts`, which predates this guide and has duplicates (two primaries, about eight grays). In new code use only the values that match a token here (`NEW_PRIMARY`, `DARK_TEXT`, `GRAY_LIGHT` and so on). Do not use `PRIMARY` (#68B030): white text on it is 2.7:1. A generated `tokens.ts` will replace the file later.

## Icons

Today: mobile has 117 own SVGs in `apps/mobile/assets/images/svg` (filled, colors inside the files); web uses lucide outline icons. Proposed: lucide for both (`lucide-react-native` on mobile), 24 grid, 2px stroke, color from tokens; active = green on soft green. Intervention type icons stay our own, redrawn on the lucide grid. The web icons in the preview come from `icons/lucide-sprite.svg` (`icons/build-lucide-sprite.mjs`).

## Before you open a PR

- [ ] I used role tokens only, no raw hex.
- [ ] The screen has one primary action.
- [ ] Status and sync in lists are icons with accessible labels, not word pills.
- [ ] All text is sentence case, 13px or larger, and `text.primary` (no gray text).
- [ ] Tap targets are 48 or larger on mobile.
- [ ] No gradient, glow, uppercase label, emoji or decorative badge.
- [ ] Any photo is real, credited in `imagery/`, and has a plain offline fallback.
- [ ] Text on a photo sits on the flat scrim.
- [ ] It works on a 390-wide phone and offline.
- [ ] If I needed something new, I added it here first.

## Next, not now

- **Animations:** how things move (sheets, sync ring, map, page changes). Until then: no new motion beyond the `motion` tokens.
- **Sounds:** field feedback such as a tree saved or an upload done. Until then: no sounds.

## Open items

- Confirm the derived pressed green `#00603A` with design.
- Map palette for the 21 intervention types: needs its own categorical set, tested on satellite and for color blindness. Until then keep the existing colors in `colors.ts` and do not add more.
- Web: set the shadcn variables to the tokens (see Platforms) and `--radius` to 16px.
- Web font: keep Inter or move to Open Sans.
- Icons: agree on lucide for mobile.
- Generate `colors.ts` and `globals.css` from `tokens.json`.
- Dark mode: not planned yet. Role names keep it possible.
- Photo credits and consent for every image in `imagery/photos/`.
- The styleguide's "TM Light Green" swatch is filled red (`#EB5757`). Not used here until design confirms it.
