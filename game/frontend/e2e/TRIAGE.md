# Triage of failing tests

Tree: branch `devion/goal-20261201-135947-83f3`, HEAD `44e53076`, clean. Nothing was fixed. This file is the only change.

## How it was run

- `npx playwright test --reporter=list`, run twice in a row from `game/frontend` (chromium). The port was freed before each run.
- Run 1: 518 passed, 11 failed. Run 2: 518 passed, 11 failed.
- The same 11 tests failed in both runs, so none of them is flaky. All 11 fail consistently.
- `npx vitest run src/verificationReal.test.ts`: 24 passed, 4 failed.
- Output of the runs was kept in `.devion-shots/run1.txt` and `run2.txt`. That folder is not committed.

## Failing tests

| # | Test | Runs failed | Cause |
|---|------|-------------|-------|
| 1 | `room-flow-viewports.spec.ts:61` at 320x568 | 2 of 2 | stale expectation |
| 2 | same, 375x667 | 2 of 2 | stale expectation |
| 3 | same, 390x844 | 2 of 2 | stale expectation |
| 4 | same, 430x932 | 2 of 2 | stale expectation |
| 5 | same, 768x1024 | 2 of 2 | stale expectation |
| 6 | same, 1366x768 | 2 of 2 | stale expectation |
| 7 | same, 1920x1080 | 2 of 2 | stale expectation |
| 8 | same, 844x390 | 2 of 2 | stale expectation |
| 9 | `room-gameplay.spec.ts:65` walk, search and loot the wardrobe, open the inventory, reload | 2 of 2 | stale expectation |
| 10 | `room-loot-all.spec.ts:62` bookshelf, bed, pillow and table give all six items | 2 of 2 | stale expectation |
| 11 | `door-garden.spec.ts:79` touch flow: room, door, garden, back in, reload | 2 of 2 | app defect (probable, not confirmed in a browser) |

### Tests 1 to 10: the backpack no longer opens the inventory (stale expectation)

- Specs: `room-flow-viewports.spec.ts` (8 viewports, line 100), `room-gameplay.spec.ts` (line 102) and `room-loot-all.spec.ts` (line 84).
- Evidence: each does `tapRoom(page, 110, 150)` ("open the inventory from the backpack") and then expects `[data-inventory]` to be visible. It stays `hidden`. Playwright logs `locator resolved to <div hidden="" role="dialog" class="inventory" data-inventory="">` and `unexpected value "hidden"`, repeated until the timeout (15 s, or 30 s in `room-gameplay`).
- Cause: the app changed on purpose. The goal's requirement is that the room backpack no longer opens the inventory. A global bag button, labelled "Open inventory", opens it instead. The backpack's open-inventory handler was removed in Round 1 ticket 4 and confirmed in Round 2 ticket 3. The three specs were not updated, so they still tap the backpack.
- The inventory pane itself works. The specs only use the wrong way to open it.
- Not an app defect. Fixing the tests means opening the inventory through the "Open inventory" bag button.
- Ticket 8 of Round 2 also saw `room-flow-viewports` fail the same way with its changes stashed, which agrees with this.

### Test 11: `door-garden.spec.ts` after LOOK OUTSIDE and BACK (app defect, probable)

- Failure: `expect(locator('[data-door-choice]')).toBeVisible()` times out after 30 s. The element is `hidden`. It fails in `walkToDoor` (line 76), called from line 152.
- Where it fails: everything before it passes. That covers the floor and object taps, the first door choice, close, a second door tap, LOOK OUTSIDE, the garden view and BACK. The failure is the first door tap after returning from the outside view, in the step "GO OUTSIDE: garden at the cottage door".
- Likely cause: in `src/main.ts`, `createOutsideView` is given `onBack: () => {}`. `OutsideView` hides the room screen and destroys the garden game on back, then unhides the room. Nothing refreshes the room's Phaser scale or re-enables its input, so the next door tap probably does nothing, and `onDoorReady` never fires. This is a reading of the code. I did not confirm it in a browser.
- Why it is not a stale expectation: LOOK OUTSIDE and BACK is the intended flow. The spec asserts that the boy stays in the room and can open the door choice again.
- Round 2 ticket 7 recorded one earlier failure of this spec at the room door walk, then 3 passes. In these two full runs it failed both times, so it is not treated as flaky here. The two other tests in this spec, the garden animations tests, passed in both runs.

## Why the record check fails (`src/verificationReal.test.ts`)

The check reads `game/frontend/VERIFICATION.md`. The file has to record exit code 0 and no failures for four commands. Of its 28 tests, 24 pass and 4 fail:

- `full e2e run > records a real exit code of 0`: the file says `Exit code: 1`.
- `full e2e run > records real pass counts and no failures`: the file says `519 passed, 10 failed`.
- `repeat e2e run > records a real exit code of 0`: the file says `Exit code: 1`.
- `repeat e2e run > records real pass counts and no failures`: the file says `1036 passed, 22 failed`.

The vitest and tsc sections pass the check (exit code 0, 476 passed, no type errors). The intro checks and the "not run" check also pass.

Cause: the check is correct, and it fails because the e2e suite itself fails. VERIFICATION.md is an honest record of a run with failures. The check will not pass until the Playwright failures above are fixed, `npm run verify` is run again on a clean committed tree, and its output is recorded.

Note on counts: `VERIFICATION.md` has 10 failures in the full run, and the plain runs here have 11. The record has 10 where these runs have 11, and the verify run was on commit `6195b045`. The failures were not mapped to specs in the record, so I can't say which one differs. The repeat run's 22 is twice 11, which fits the same set.
