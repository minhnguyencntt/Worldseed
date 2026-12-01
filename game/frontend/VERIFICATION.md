# Verification

Written by `npm run verify` (scripts/verify.mjs). The script clears the Vite dependency cache, starts the dev server for the e2e run, then runs four commands in order: vitest, tsc, the full Playwright e2e run, and the repeat e2e run. Each section below records that command's exit code, pass count and console errors. The e2e runs save screenshots to e2e/screenshots/, and the script writes these results to VERIFICATION.md.

## Vitest

- Command: `npx vitest run`
- Exit code: 0
- Passed: 361 passed (361)
- Console errors: none reported

## tsc

- Command: `npx tsc --noEmit`
- Exit code: 0
- Passed: 1 passed (no type errors)
- Console errors: none reported

## Full e2e run

- Command: `npm run test:e2e`
- Exit code: 0
- Passed: 452 passed
- Console errors: none reported

## Repeat e2e run

- Command: `node scripts/free-port.mjs 5180 && npx playwright test --repeat-each=2`
- Exit code: 0
- Passed: 904 passed
- Console errors: none reported

### Screenshot review

Source: the screenshots in `e2e/screenshots/` written by the final verify run (all files share one timestamp, 16:21). This review only reads those files; it ran nothing new. All eight viewports are present, and I opened all eight `room-*` images and looked at each. The dialogue text in these shots is the full line "HELLO, TRAVELER! I FOUND A TINY SEED. WILL YOU HELP ME GROW A WORLD?". The other families (`start-*`, `flow-*`, `panes-*`, `anim-position-*`) are outside this review.

- 320x568: the last line of the dialogue is NOT fully visible, it is clipped. Only "HELLO, TRAVELER! I FOUND A TINY SEED." fits in four lines, and the next line ("WILL YOU...") is cut off at the bottom edge of the box, so "HELP ME GROW A WORLD?" is hidden below it. The panel scrolls inside itself, so nothing is lost, but the end of the text cannot be read without scrolling. Signboard, room objects, boy and START JOURNEY button are visible, with no overlap and no horizontal overflow. Severity: medium.
- 375x667: the dialogue is clipped, showing four lines up to "HELP ME GROW A"; the last word "WORLD?" is hidden and needs a scroll inside the box. Signboard, room objects, boy and button are visible, no overlap, no horizontal overflow. Severity: low.
- 390x844: the dialogue is fully visible in four lines, ending "WORLD?". No clipping, no overlap, no horizontal overflow; the button is visible. The room is drawn small with empty navy bands above and below inside its frame. Signboard, room objects, boy and button are all visible.Severity: low.
- 430x932: the dialogue is fully visible in four lines, ending "GROW A WORLD?". No clipping, overlap or horizontal overflow; the button is visible. Large empty navy bands around the room. Signboard, room objects, boy and button are all visible.Severity: low.
- 768x1024: the dialogue is fully visible in two lines. No clipping, overlap or horizontal overflow; the button is visible. Empty navy band under the room. Signboard, room objects, boy and button are all visible.Severity: none.
- 844x390: landscape layout with the signboard and dialogue on the left and the room on the right; the dialogue is fully visible in four lines. The START JOURNEY button sits under the dialogue and is visible. No overlap, clipping or horizontal overflow. Signboard, room objects, boy and button are all visible.Severity: none.
- 1366x768: the dialogue is fully visible on one line. Signboard, room objects, boy and button are visible; no overlap, clipping or horizontal overflow. Severity: none.
- 1920x1080: the dialogue is fully visible on one line. Signboard, room objects, boy and button are visible; no overlap, clipping or horizontal overflow. Severity: none.

Defects:

- Medium: at 320x568 the last line of the dialogue is clipped (not fully visible) and the text has to be scrolled inside its panel.
- Low: at 375x667 the final word of the dialogue is hidden until the panel is scrolled.
- Low: at 390x844 and 430x932 the room leaves large empty navy bands inside its frame.
- Low: at all viewports the boy stands on top of the door cabinet in front of him, so they overlap in the scene (a depth-order issue, not UI clipping).
- No hidden controls and no horizontal overflow at any of the eight viewports. No critical or high defects were found.
