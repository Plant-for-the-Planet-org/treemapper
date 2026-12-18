# Moving the apps to the tokens

How to bring `apps/mobile` and `apps/web` from today's colors to `tokens/tokens.json`.
Counts are from `develop` on 18 Dec 2026.

## The palette after the cut

| Family | Values | Role |
|---|---|---|
| Green | 700 `#007A49`, 800 `#00603A`, 200 `#BFDED2`, 50 `#F0FAF4` | Action, pressed, switch track and focus halo, selected and synced fills |
| Gray | 0 `#FFFFFF`, 50 `#F9F9F9`, 200 `#E6E9EC`, 500 `#828282`, 900 `#333333` | Surfaces, page, lines and disabled fills, input borders and inactive icons, all text |
| Red | 700 `#C0392B`, 500 `#EB5757`, 50 `#FFF3F3` | Error text, error borders, error fill |
| Yellow | 800 `#7A5B00`, 500 `#F3BB44`, 50 `#FFF8E4` | Waiting text, dot, fill |

Today mobile uses 17 grays and 4 greens, and web uses 10 Tailwind grays plus 8 slate grays.

## Order

1. **Change values, not names.** In `apps/mobile/src/utils/constants/colors.ts`, point every constant at its token value (table below). Screens change color without touching a screen file. One PR, check the main screens on a phone.
2. **Web theme.** Set the shadcn variables in `apps/web/src/app/globals.css` (table below). One PR, check the dashboard pages.
3. **Delete unused constants.** About 30 constants in `colors.ts` have no use (list below).
4. **Rename as you touch.** When a screen is edited for other work, swap old constant names for token names. Do not do a big rename PR.
5. **Raw hex.** 182 hex values sit in mobile `.tsx` files and 504 in web `.tsx` files. Replace them when the file is touched. Later, a lint rule fails on new raw hex.

The biggest visible change is text: mobile body text moves from `#4D5153` (282 uses) to `#333333`, and gray text becomes Core Text.

## Mobile: `colors.ts` to tokens

| Constant | Today | Uses | Token | Note |
|---|---|---|---|---|
| `WHITE` | `#FFFFFF` | 303 | `surface.raised` / `text.on-action` | |
| `TEXT_COLOR` | `#4D5153` | 282 | `text.primary` | Darker: `#333333` |
| `NEW_PRIMARY` | `#007A49` | 261 | `action.primary` | Same value |
| `TEXT_LIGHT` | `#828282` | 108 | `text.primary` for text, `icon.inactive` for icons | No gray text |
| `GRAY_LIGHT` | `#E6E9EC` | 68 | `border.subtle` | Same value |
| `BACKDROP_COLOR` | `#FAFAFA` | 59 | `surface.canvas` | `#F9F9F9` |
| `DARK_TEXT_COLOR` | `#4F4F4F` | 55 | `text.primary` | |
| `PRIMARY_DARK` | `#007A49` | 50 | `action.primary` | Duplicate of `NEW_PRIMARY` |
| `GRAY_BACKDROP` | `#E0E0E0` | 32 | `border.subtle` or `surface.disabled` | |
| `DARK_TEXT` | `#333333` | 29 | `text.primary` | Same value |
| `ALERT` | `#e74c3c` | 27 | `text.error` / `border.error` | |
| `GRAY_TEXT` | `#c4c4c4` | 26 | `text.disabled` (placeholders) or `border.subtle` | |
| `GRAY_LIGHTEST` | `#707070` | 23 | `text.primary` or `icon.inactive` | |
| `BLACK` | `#000000` | 22 | `text.primary`, or `surface.scrim` for overlays | |
| `GRAY_BORDER` | `#9e9e9e` | 15 | `border.default` | |
| `PLANET_BLACK` | `#2F3336` | 11 | `text.primary` | |
| `LIGHT_RED` | `#FD0B0B` | 11 | `text.error` | |
| `GRAY_DARK` | `#D3D3D3` | 11 | `border.subtle` | |
| `LIGHT_PRIMARY` | `#E1EDE8` | 9 | `surface.selected` | `#F0FAF4` |
| `BACKDROP_RED` | `#EB5757` | 9 | `border.error` / `status.failed-bg` | |
| `PRIMARY` | `#68B030` | 8 | `action.primary` | White on it fails (2.7:1) |
| `WARNING` | `#e67e22` | 6 | `status.pending-text` | |
| `PALE_WHITE` | `#FAF9F5` | 6 | `surface.canvas` | |
| `LIGHT_BORDER_COLOR` | `#D5D5D5` | 6 | `border.subtle` | |
| `SUCCESS` | `#2ecc71` | 5 | `status.synced-text` | |
| `LIGHT_AMBER` | `#FDD015` | 4 | `status.pending-bg` | |
| `GRAY_MEDIUM` | `#E1E2E2` | 2 | `border.subtle` | |
| `SHADOW_BORDER` | `#f2ebdd` | 1 | `border.subtle` | |
| `LINEAR_INTERMEDIATE` | `#348F39` | 1 | `action.primary` | |

**Map colors stay for now.** `SINGLE_TREE`, `MULTI_TREE`, `RECRUIT_PLANT_THEME` and the intervention type colors (`FIREBREAKS`, `FENCING`, `DIRECT_SEEDING` and so on) color map layers. They move to a separate map palette later (see Open items in `DESIGN.md`). Do not use them in the interface.

**Unused, delete:** `VIVID_RED`, `VIBRANT_YELLOW`, `TURQUOISE_BLUE`, `TANGERINE_ORANGE`, `SUNSHINE_YELLOW`, `RUBY_RED`, `ROYAL_BLUE`, `RGB_TRANSPARENT`, `PLANET_RED`, `PLANET_PURPLE`, `PLANET_GRAY`, `PLANET_CRIMSON`, `PLANET_CHOCOLATE`, `PLANET_CHOCOLATE_GRADIENT_1`, `PLANET_CHOCOLATE_GRADIENT_2`, `PLANET_BLUE`, `PALE_RED`, `MAGENTA_PINK`, `LIME_GREEN`, `JADE_GREEN`, `FUCHSIA_PINK`, `EMERALD_GREEN`, `ELECTRIC_PURPLE`, `DISABLE`, `BRIGHT_ORANGE`, `AQUAMARINE_BLUE`, `AMETHYST_PURPLE`.

## Web: shadcn variables to tokens

Keep shadcn and its class names. Change only the values in `globals.css`.

| Variable | Today | Token | Value |
|---|---|---|---|
| `--primary` | `#008236` | `action.primary` | `#007A49` |
| `--primary-foreground` | white | `text.on-action` | `#FFFFFF` |
| `--foreground` | `#09090b` | `text.primary` | `#333333` |
| `--muted-foreground` | `#71717b` | `text.primary` | `#333333` |
| `--background`, `--card` | white | `surface.raised` | `#FFFFFF` |
| `--muted`, `--secondary` | `#f4f4f5` | `surface.canvas` | `#F9F9F9` |
| `--accent`, `--sidebar-accent` | `#f4f4f5` | `surface.selected` | `#F0FAF4` |
| `--border`, `--input` | `#e4e4e7` | `border.subtle` | `#E6E9EC` |
| `--ring` | `#9f9fa9` | `border.focus` | `#007A49` |
| `--sidebar` | `#fafafa` | `surface.sunken` | `#F9F9F9` |
| `--destructive` | (shadcn red) | `text.error` | `#C0392B` |
| `--radius` | `0` | `radius.lg` | `16px` |

`text-muted-foreground` is used 827 times, so setting it to Core Text removes most gray text on web in one change. Hierarchy then comes from size and weight.

**Tailwind grays in class names** (`text-gray-500`, `bg-gray-100`, `border-slate-200` and so on, about 1,200 uses): swap to the theme classes (`text-foreground`, `bg-muted`, `border-border`) when a file is touched. The 295 `green-*` and `emerald-*` classes become `primary` classes.
