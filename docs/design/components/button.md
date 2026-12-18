# Button

Web: `apps/web/src/components/ui/button.tsx`. Mobile: the app's button component.

| Variant | Use | Look |
|---|---|---|
| Primary | The one main action on a screen | `action.primary` fill, `text.on-action` label |
| Secondary | A second choice next to primary | `surface.raised` fill, 1.5px `action.primary` border, `text.action` label |
| Text | Low-weight actions: Skip, Cancel, Learn more | No fill, no border, `text.action` label |
| Destructive | Delete, remove | Secondary shape with `border.error` and `text.error` |
| Disabled | Any variant that cannot be used yet | `surface.disabled` fill, `text.disabled` label, no border |

## Size and shape

- Shape: `radius.pill`.
- Height: 48 (`size.target`). Web may use 40 in dense tables, never smaller.
- Label: mobile `button` (17/600), web 15/600. Sentence case. A verb: "Save tree", not "OK".
- Full width on mobile when it is the screen's main action, inside 16 margins.
- Icon before the label only when it adds meaning (an Add plus). 20px, same color as the label.

## States

- Pressed / hover: `action.primary-pressed`. No scale or bounce.
- Focus: 2px `border.focus` ring, 2px offset.
- Loading: keep the label, add a small spinner before it, disable the button. Do not swap the label for a spinner.

## Do not

- Two primary buttons on one screen.
- Gradient fills, shadows on buttons, uppercase labels.
- Green buttons for destructive actions.
