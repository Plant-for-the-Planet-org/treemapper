# Intervention card

One row in the Interventions list, on mobile and web.

## Anatomy

1. **Thumbnail** 56 by 56, `radius.sm`. The field photo if there is one. Without a photo: `surface.sunken` with the type icon in `icon.inactive`. No colored icon tiles.
2. **Title** in `card-heading`: count and type, "8 trees planted", "136 m fire break".
3. **Meta line** in `body` (13) `text.primary`, each part with a 14px icon instead of dots: capture type (`map-pin` point, `route` line, `pentagon` polygon), `leaf` species count, `calendar` date.
4. **Status and sync icons** on the title line, right aligned (see `status.md`). No word pills.
5. **Action** (optional): an icon button, 48 tap area, `icon.inactive` icon. Edit for incomplete records only.

## Surface

- Mobile: `surface.raised`, `radius.sm`, padding 12, 1px `border.subtle`. 8 between cards.
- Web: a table row or a card with `radius.lg` and padding 16, same content order.
- Tap the whole card to open the record. Selected state: `surface.selected` with a 1.5px `border.focus`.

## Do not

- A corner tab with an uppercase status.
- A colored fill per intervention type. Type color belongs to the map, not the list.
- More than one action icon.
