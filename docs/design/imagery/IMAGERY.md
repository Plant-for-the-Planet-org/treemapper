# Photos

TreeMapper shows real restoration. Photos are how people feel that before they read a word,
so they get the space that other products give to illustration and decoration.

## What a good photo is

- **Real and specific.** A real site, a real person at work, a real plot from the air. The place should be recognizable to the people who work there.
- **Work, not posing.** Hands in soil, a worker walking a site, a drone line over a plot. Nobody looking at the camera and smiling.
- **Natural light and color.** No filters, no duotone, no color grading to match the brand. The green in the photo is the land's green, not ours.
- **Level and calm.** Horizon level. One clear subject. Space for text where text will go.

## Where photos go

| Place | Ratio | Notes |
|---|---|---|
| Web hero, sign-in, onboarding | 16:9 | Full bleed. Text on the flat scrim. |
| Project and site header | 16:9 web, 4:3 mobile | The project's own photo. Fallback below. |
| Intervention and tree records | 1:1 thumbnail, 4:3 detail | The photo the field worker took. Never replaced by a stock image. |
| Empty states | 4:3 | A real site photo with one sentence and one action. |

Inside working screens (forms, tables, the map) photos stay out of the way. The map is the image there.

## Text on a photo

- Only over `surface.scrim`: flat black at 45%. Never a gradient.
- White text (`text.on-action`), heading or display style, at most two lines plus one button.
- Keep faces and the subject clear of the text.

## Offline and slow connections

- A photo never blocks a task. Load it last.
- Offline, show `surface.sunken` with the site or project name in `text.primary`. No shimmer, no placeholder illustration.
- Serve at most 1600px wide on web and 1080px on mobile, JPEG quality about 78.

## Credit and consent

- Every file in `photos/` has a line in the table below: who took it, where, when.
- Show the credit on large uses (heroes, headers) in `body` size, `text.on-action` on the scrim.
- Recognizable people need their consent. Children only with a guardian's written consent.
- This repo is public. Never add a photo we may not publish.

## Never

- Stock photos, AI-made images, or illustrations standing in for a real place.
- Photos of one country used to stand for another.
- Logos or brands as the main subject (a cap logo in passing is fine).

## Photos in this folder

Plant-for-the-Planet's own photos (Planet CI), confirmed 18 Dec 2026. Fill in place and year where known.

| File | What | Where | Credit | Consent |
|---|---|---|---|---|
| `drone.jpg` | Drone view of a plot with tree points over it | to confirm | Plant-for-the-Planet | no people |
| `planting.jpg` | Planter putting a seedling in burned ground | to confirm | Plant-for-the-Planet | to confirm |
| `worker.jpg` | Field worker walking a site, from behind | to confirm | Plant-for-the-Planet | not recognizable |
| `mountain.jpg` | Person walking toward a mountain, from behind | to confirm | Plant-for-the-Planet | not recognizable |
| `pines.jpg` | Young pine forest on a slope | to confirm | Plant-for-the-Planet | no people |
| `road.jpg` | Forest road through pines | to confirm | Plant-for-the-Planet | no people |
