# Text input

Web: `apps/web/src/components/ui/input.tsx`. Mobile: the form field components.

- Label above the field, `body` (13) in `text.primary`, weight 600. Never only a placeholder.
- Field: height 48, `radius.sm`, `surface.raised`, 1px `border.default`, value in `body-lg` (15) `text.primary`.
- Placeholder: an example value ("e.g. 12"), in `text.disabled`. Not the label.
- Focus: 1.5px `border.focus`.
- Error: 1.5px `border.error`, message under the field in `body` `text.error`. Say how to fix it: "Enter a height in meters", not "Invalid".
- Helper text under the field in `body` `text.primary`.
- Units sit inside the field on the right (cm, m) in `body` `text.primary`.
- Number fields open the number keypad on mobile.
