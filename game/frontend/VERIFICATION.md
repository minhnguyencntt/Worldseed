# Verification

Written by `npm run verify` (scripts/verify.mjs). The script clears the Vite dependency cache, starts the dev server for the e2e run, then runs four commands in order: vitest, tsc, the full Playwright e2e run, and the repeat e2e run. Each section below records that command's exit code, pass count and console errors. The e2e runs save screenshots to e2e/screenshots/, and the script writes these results to VERIFICATION.md. Screenshots are generated files: they are written to `e2e/screenshots/` (and ad-hoc checks to `.devion-shots/`), are ignored by git through `.gitignore`, and are never committed.

Run on 2026-12-01 with `npm run verify` on commit d9a5b4f4 (HEAD; the only uncommitted file was the new `src/verificationFullRun.test.ts`, which is untracked).

## Vitest

- Command: `npx vitest run --exclude '**/verificationReal.test.ts'`
- Exit code: 1
- Passed: 10 failed | 480 passed (490)
- Console errors: none reported

## tsc

- Command: `npx tsc --noEmit`
- Exit code: 0
- Passed: 1 passed (no type errors)
- Console errors: none reported

## Full e2e run

- Command: `npm run test:e2e`
- Exit code: 1
- Passed: 531 passed, 1 failed
- Console errors: none reported

## Repeat e2e run

- Command: `node scripts/free-port.mjs 5180 && npx playwright test --repeat-each=2`
- Exit code: 1
- Passed: 1063 passed, 1 failed
- Console errors: none reported

### Screenshot review

Source: fresh screenshots from this verify run in `e2e/screenshots/` (door-garden families `room`, `door-choice`, `outside` and `garden`, eight viewports each, written 2026-12-01 23:46-23:47). Opened: all four screens at 320x568, the door choice at 844x390, and the garden at 1366x768. Screenshots stay out of git.

- room at 320x568: header, framed room scene, dialogue and bag button sit in order with no overlap and no horizontal overflow. The dialogue text is captured mid-typing ("I FOU"), so it looks clipped; it is the typewriter, not a clip. The pixel-art style matches the room art, with crisp pixels.
- door choice at 320x568: the modal sits over the dimmed room; the close button, LOOK OUTSIDE and GO OUTSIDE are separate rows with no overlap, all inside the viewport, text readable, no clipping. The dimmed dialogue behind is cut at the bottom (background, not critical). Pixel style consistent with the wooden frame and amber button. At 844x390 the panel sits over the scene column and does not overlap the dialogue or itself.
- outside view at 320x568: the garden is shown inside the wooden frame with the boy's line in the dialogue box and a BACK button below. No overlap, no clipping, the text is readable and the pixel-art garden matches the room's style. One defect (Medium): the boy is drawn on the cottage roof instead of in front of the door.
- garden at 320x568: the signboard OUTSIDE THE COTTAGE with the subtitle, framed scene, dialogue and the single bag button are all readable, with no overlap and no clipping. The scene is letterboxed with navy bands above and below. At 1366x768 the art is centred with large empty navy margins. The boy again appears on the cottage roof (Medium). The pixel-art style is consistent: hen, washing and the game shell are visible.
- The other viewports were not opened one by one. Their geometry assertions in `door-garden-viewports.spec.ts` passed in this run.
