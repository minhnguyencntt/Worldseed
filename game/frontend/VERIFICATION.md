# Verification

Taken only from the outputs of the earlier tickets. The earlier sessions had no shell, so none of the four commands has a real exit code or a pass count on record. Nothing here is invented.

## vitest

- Command: `cd game/frontend && npx vitest run`
- Exit code: not run
- Passed: not run
- Console errors: not run
- Note: no full-suite output was saved by the earlier tickets.

## tsc

- Command: `cd game/frontend && npx tsc --noEmit`
- Exit code: not run
- Passed: not run
- Console errors: not run
- Note: the only evidence is a run of `src/typecheck.test.ts` (1 of 1 passing), which is not the `tsc` command itself, so it is not recorded as an exit code.

## Full e2e run

- Command: `cd game/frontend && node scripts/free-port.mjs 5180 && npm run test:e2e`
- Exit code: not run
- Passed: not run
- Console errors: not run
- Note: the only evidence is a run of `src/e2eSuite.test.ts`, which showed no per-spec counts and no console-error result.

## Repeat e2e run

- Command: `cd game/frontend && node scripts/free-port.mjs 5180 && npm run test:e2e`
- Exit code: not run
- Passed: not run
- Console errors: not run
- Note: no repeat run of the full suite was recorded. A separate `--repeat-each` run of five room specs is not the full suite, so it is not counted here.

### Screenshot review

Reviewed by eye against the room description and `src/art/characters.md`. The saved screenshots in `e2e/screenshots/` came from the room, flow, panes and anim-position specs. I opened all eight `room-*` images, `flow-320x568`, `panes-journey-844x390` and `anim-position-390x844`. The other flow, panes and anim-position images were not opened. I did not re-run the e2e suite, so the images are the ones already saved on the branch.

In every room screenshot the gold button is the single START JOURNEY button, the signboard reads JOURNEY LOG with DAY 0 • THE DEPARTURE, and the room shows the bookshelf, bed, window with bird, map, wardrobe, table with Game Shell and journal, backpack and heavy door. The boy matches the description: messy brown hair, green tunic, backpack and staff.

- 320x568: signboard visible, unclipped; room objects all visible, unclipped; boy visible; dialogue 4th line is cut off at the bottom of the box (typing text, scrolls inside); gold button visible, unclipped. Severity: medium.
- 375x667: signboard visible, unclipped; room objects all visible, unclipped; boy visible; dialogue text ends at "GROW A", the rest scrolls inside the box; gold button visible, unclipped. Severity: low.
- 390x844: signboard visible, unclipped; room objects all visible, unclipped (large empty navy band above and below); boy visible; dialogue full text visible; gold button visible, unclipped. Severity: low.
- 430x932: signboard visible, unclipped; room objects all visible, unclipped (large empty navy band); boy visible; dialogue full text visible; gold button visible, unclipped. Severity: low.
- 768x1024: signboard visible, unclipped; room objects all visible, unclipped; boy visible; dialogue full text visible; gold button visible, unclipped. Severity: none.
- 844x390: signboard visible, unclipped; room objects all visible, unclipped (smaller room beside the signboard); boy visible; dialogue full text visible; gold button visible, unclipped. Severity: none.
- 1366x768: signboard visible, unclipped; room objects all visible, unclipped; boy visible; dialogue full text visible; gold button visible, unclipped. Severity: none.
- 1920x1080: signboard visible, unclipped; room objects all visible, unclipped; boy visible; dialogue full text visible; gold button visible, unclipped. Severity: none.

Other things seen:

- `flow-320x568`: the dialogue shows "YOU TAKE THE TRAVEL CLOAK." in full, and the room, boy and gold button are visible.
- `anim-position-390x844`: the bird is on the window sill and the Game Shell is on the table. The dialogue was mid-typing ("HELLO, TRA"), which is expected.
- `panes-journey-844x390`: the journey pane is a modal over the room and covers the signboard, room and button as intended. The list scrolls inside the pane and CLOSE is visible.

Defects:

- Medium: at 320x568 the dialogue's last visible line is clipped at the bottom edge while the text is typing. The text scrolls inside its own panel, so nothing is lost, but the cut-off line looks unfinished.
- Low: at 375x667 the dialogue box shows four lines and the rest has to be scrolled.
- Low: at 390x844 and 430x932 the room is drawn at an integer zoom, so it leaves large empty navy bands inside its frame.
- Low: at spawn the boy overlaps the top of the heavy door in front of him (all viewports). It is a depth-order issue, not clipping.
- No critical or high defects were found.
