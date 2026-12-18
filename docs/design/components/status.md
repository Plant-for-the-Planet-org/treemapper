# Status

**Icons over words.** In cards, lists and tables, status and sync are icons. The word lives in the accessible label, the tooltip and the detail view.

## Review status icon (lists and cards)

| State | Icon (lucide) | Color |
|---|---|---|
| Approved | `circle-check` | `action.primary` |
| In review | `clock` | `status.pending-text` |
| Draft, Incomplete | `circle-dashed` | `text.primary` |
| Rejected | `circle-x` | `text.error` |

20px on the title line, right side. Each shape is different, so it reads without color.

## Status pill (detail views and headers only)

Review state of a record (Approved, In review, Draft, Incomplete). A word on a soft fill. Never a dot or color alone. For sync, see below.

| State | Word | Tokens |
|---|---|---|
| Approved, complete | "Approved" | `status.synced-bg` / `status.synced-text` |
| Waiting | "In review" | `status.pending-bg` / `status.pending-text` |
| Draft | "Incomplete", "Draft" | `status.incomplete-bg` / `status.incomplete-text` |
| Problem | "Rejected" | `status.failed-bg` / `status.failed-text` |

- Shape: `radius.pill`, padding 4 by 10.
- Text: `label` (12/600), sentence case.
- Place it on the same line as the record title or as the first line under it. Not as a tab hanging off the card edge.
- An icon before the word is allowed for sync states only, same color as the word.

On web, use shadcn `Badge` with these tokens. Do not add new badge colors.

## Sync: one cloud icon

Like Google Photos. Sync is never a word pill.

| State | Icon (lucide) | Color |
|---|---|---|
| Everything uploaded | `cloud-check` | `action.primary` |
| Uploading | `cloud-upload` with a progress ring | `action.primary` |
| Offline, saved on the phone | `cloud-off` | `text.primary` |
| Upload failed | `cloud-alert` | `base.red.500` |

- Map home: one round button in the top row, right side. Tap it for a sheet: progress, what is left, last synced, pause or retry.
- Cards and list rows: the same icon, 20px, on the title line. Give it an accessible label ("Synced", "Upload failed").
- The shape carries the meaning, so it works without color and in sun.
