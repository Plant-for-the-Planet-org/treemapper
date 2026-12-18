# Map controls

The map fills the screen. Everything else floats over it.

- **Map buttons:** round, 44 (`size.map-button`), white (`surface.raised`) with a `text.primary` icon, `elevation.floating`. Green only when the button is on (a filter applied, location following). Stack them on the right, 16 from the edge, 8 apart. Each has an accessible label.
- **Bottom bar:** `surface.raised`, top corners `radius.lg`, `elevation.sheet`, height 72 plus the safe area. Tabs: icon 24 and `label` text. Active tab in `action.primary`, others in `text.primary`.
- **Add button:** raised 56 circle (`size.add-button`) in `action.primary` with a 4px white ring, sitting 28 above the bar. It opens the Add menu. No green glow under it: it uses `elevation.floating` like other floating parts.
- **Bottom sheets:** `surface.raised`, top corners `radius.lg`, a grab handle 40 by 4 in `border.default`, title in `section`, one primary button at the bottom.
- **Sync:** one cloud button in the top row, see `status.md`.
- **Project and site:** a pill in the top row between menu and sync, "Project · Site", tap to change.
- **Map credit:** not on the mobile map. Show the imagery credit ("Imagery © Esri") in the layers sheet.

Keep the center of the map clear. Never stack more than four map buttons. On the map, green means "you can act" (Add) or "this is on". Everything else floats in white.
