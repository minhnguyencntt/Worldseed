# Verification

Written by `npm run verify` (scripts/verify.mjs). The script clears the Vite dependency cache, starts the dev server for the e2e run, then runs four commands in order: vitest, tsc, the full Playwright e2e run, and the repeat e2e run. Each section below records that command's exit code, pass count and console errors. The e2e runs save screenshots to e2e/screenshots/, and the script writes these results to VERIFICATION.md.

## Vitest

- Command: `npx vitest run --exclude '**/verificationReal.test.ts'`
- Exit code: 0
- Passed: 348 passed (348)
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

Source: the `room-*` screenshots in `e2e/screenshots/` written by the final verify run (all files share one timestamp, 17:16, and come from the passing run above, taken after the Dialogue.ts change that scrolls the text to its bottom). I opened all eight and looked at each. The dialogue text is the full line "HELLO, TRAVELER! I FOUND A TINY SEED. WILL YOU HELP ME GROW A WORLD?". The other families (`start-*`, `flow-*`, `panes-*`, `anim-position-*`) are outside this review.

- 320x568: the last line of the dialogue is fully visible, not clipped: the text area is scrolled to its bottom and shows "WILL YOU HELP ME GROW A WORLD?" in four lines, with "WORLD?" ending above the box's bottom border. The earlier words ("HELLO, TRAVELER! I FOUND A TINY SEED.") are scrolled out of view above, so the panel scrolls on purpose. No overlap with the START JOURNEY button, no horizontal overflow, no hidden controls; signboard, room objects, boy and button are visible. Severity: low.
- 375x667: the last line of the dialogue is fully visible, not clipped: five lines show "TRAVELER! I FOUND A TINY SEED. WILL YOU HELP ME GROW A WORLD?" ending in "WORLD?"; only the opening "HELLO," is scrolled out above. No overlap, no horizontal overflow, no hidden controls; the button is visible. Signboard, room objects, boy and button are visible. Severity: low.
- 390x844: the whole dialogue is visible in four lines, ending "WORLD?". No clipping, overlap or horizontal overflow; the button is visible. The room is drawn small with empty navy bands above and below inside its frame. Signboard, room objects, boy and button are visible. Severity: low.
- 430x932: the whole dialogue is visible in four lines, ending "GROW A WORLD?". No clipping, overlap or horizontal overflow; the button is visible. Large empty navy bands around the room. Signboard, room objects, boy and button are visible. Severity: low.
- 768x1024: the whole dialogue is visible in two lines. No clipping, overlap or horizontal overflow; the button is visible. Empty navy band under the room. Signboard, room objects, boy and button are visible. Severity: low.
- 844x390: landscape layout with the signboard and dialogue on the left and the room on the right; the whole dialogue is visible in four lines and the START JOURNEY button sits under it. No overlap, clipping or horizontal overflow, no hidden controls. Signboard, room objects, boy and button are visible. Severity: none.
- 1366x768: the whole dialogue is visible on one line. Signboard, room objects, boy and button are visible; no overlap, clipping or horizontal overflow, no hidden controls. Severity: none.
- 1920x1080: the whole dialogue is visible on one line. Signboard, room objects, boy and button are visible; no overlap, clipping or horizontal overflow, no hidden controls. Severity: none.

Defects:

- Low: at 320x568 and 375x667 the start of the dialogue is scrolled out of view (the last line is visible, the first words are not) and nothing shows that the panel scrolls.
- Low: at 390x844, 430x932 and 768x1024 the room leaves large empty navy bands inside its frame.
- Low: at all viewports the boy stands on top of the door cabinet in front of him, so they overlap in the scene (a depth-order issue, not UI clipping).
- No hidden controls and no horizontal overflow at any of the eight viewports. No critical or high defects were found.
