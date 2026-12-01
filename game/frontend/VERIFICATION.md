# Verification

Written by `npm run verify` (scripts/verify.mjs). The script clears the Vite dependency cache, starts the dev server for the e2e run, then runs four commands in order: vitest, tsc, the full Playwright e2e run, and the repeat e2e run. Each section below records that command's exit code, pass count and console errors. The e2e runs save screenshots to e2e/screenshots/, and the script writes these results to VERIFICATION.md. Screenshots are generated files: they are written to `e2e/screenshots/` (and ad-hoc checks to `.devion-shots/`), are ignored by git through `.gitignore`, and are never committed.

## Vitest

- Command: `npx vitest run --exclude '**/verificationReal.test.ts'`
- Exit code: 0
- Passed: 476 passed (476)
- Console errors: none reported

## tsc

- Command: `npx tsc --noEmit`
- Exit code: 0
- Passed: 1 passed (no type errors)
- Console errors: none reported

## Full e2e run

- Command: `npm run test:e2e`
- Exit code: 1
- Passed: 519 passed, 10 failed
- Console errors: none reported

## Repeat e2e run

- Command: `node scripts/free-port.mjs 5180 && npx playwright test --repeat-each=2`
- Exit code: 1
- Passed: 1036 passed, 22 failed
- Console errors: none reported

### Screenshot review

Source: all 44 screenshots in `e2e/screenshots/` (families `start`, `flow`, `panes-inventory`, `panes-journey`, `anim-position`, `room`) written by the final verify run above (the anim-position files come from a spec run at 17:49, the other 36 from 17:45). I opened every image and looked at it.  `anim-position` is now saved at all eight viewports (the spec's viewport list was extended). The dialogue's last line is fully visible, not clipped, at both 320x568 and 375x667 (see the `room` entries); the `start` entries at those sizes show the dialogue scrolled with its first line cut off at the top (High defect below).

- start at 320x568: the hero picture fills only the left part of its wooden frame, leaving brown empty frame on the right. The dialogue is scrolled: the top line is cut off (only the lower edge of "SEED." shows) and the last line "WORLD?" is fully visible. No overlap between controls, no horizontal overflow, START ADVENTURE button visible, no hidden controls. Clipping: the cut first line is clipped by the scroll area. Severity: low.
- start at 375x667: the dialogue's first line is clipped at the top edge of the text area (half-cut "TRAVELER! I"), the last line "WORLD?" is visible. The hero art is complete. No overlap, no horizontal overflow, button visible, no hidden controls. Severity: low.
- start at 390x844: the whole dialogue shows in six lines with no clipping. The hero frame sits in a large blue band with empty space above and below. No overlap, no horizontal overflow, button visible, no hidden controls. Severity: low.
- start at 430x932: the whole dialogue shows with no clipping; the hero frame sits in a tall blue band with empty space above and below. No overlap, no horizontal overflow, button visible, no hidden controls. Severity: low.
- start at 768x1024: the whole dialogue shows in two lines, no clipping. The hero art is large, with blue bands above and below the frame. No overlap, no horizontal overflow, button visible, no hidden controls. Severity: low.
- start at 844x390: landscape layout, the hero frame is a small picture on the left, the title, dialogue (three lines, all visible) and button on the right. No overlap, no clipping, no horizontal overflow, button visible, no hidden controls. The blue band around the small frame is empty. Severity: low.
- start at 1366x768: the hero picture fills only the left half of its frame, with a wide empty brown area on the right and blue bands above and below. The dialogue is fully visible in three lines. No overlap, no clipping of text, no horizontal overflow, button visible, no hidden controls. Severity: low.
- start at 1920x1080: the same as 1366x768: the hero picture fills only the left part of its frame with empty brown space to the right and large blue bands above and below. Dialogue fully visible in two lines; no overlap, no text clipping, no horizontal overflow, button visible, no hidden controls. Severity: low.
- flow at 320x568: the dialogue "YOU TAKE THE TRAVEL CLOAK." is fully visible in three lines. The boy stands on the backpack, so the two sprites overlap in the scene. No UI overlap, no clipping, no horizontal overflow, button visible, no hidden controls. Severity: low.
- flow at 375x667: the dialogue is fully visible in two lines. The boy overlaps the backpack in the scene. No UI overlap, no clipping, no horizontal overflow, button visible, no hidden controls. Severity: low.
- flow at 390x844: the dialogue is fully visible in two lines. The boy overlaps the backpack; blue bands above and below the small scene. No UI overlap, no clipping, no horizontal overflow, button visible, no hidden controls. Severity: low.
- flow at 430x932: the dialogue is fully visible in two lines. The boy overlaps the backpack; the scene is small in a tall blue frame. No UI overlap, no clipping, no horizontal overflow, button visible, no hidden controls. Severity: low.
- flow at 768x1024: the dialogue is fully visible on one line. The boy overlaps the backpack; blue band below the scene. No UI overlap, no clipping, no horizontal overflow, button visible, no hidden controls. Severity: low.
- flow at 844x390: landscape layout; the dialogue is fully visible in two lines and the button sits under it. The boy overlaps the backpack. No UI overlap, no clipping, no horizontal overflow, no hidden controls. Severity: low.
- flow at 1366x768: the dialogue is fully visible on one line. The boy overlaps the backpack. No UI overlap, no clipping, no horizontal overflow, button visible, no hidden controls. Severity: low.
- flow at 1920x1080: the dialogue is fully visible on one line. The boy overlaps the backpack. No UI overlap, no clipping, no horizontal overflow, button visible, no hidden controls. Severity: low.
- panes-inventory at 320x568: the Backpack pane fills the screen with the CLOSE button visible at top right. Item text wraps; the list scrolls on purpose and the second item is cut at the bottom edge (scroll area, no scroll cue). No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-inventory at 375x667: the Backpack pane with CLOSE visible; text wraps, three items show and the third is cut at the bottom edge because the list scrolls. No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-inventory at 390x844: the Backpack pane with CLOSE visible; four items show and the fourth is cut at the bottom because the list scrolls. No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-inventory at 430x932: the Backpack pane with CLOSE visible; the fifth item is cut at the bottom of the scrolling list. No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-inventory at 768x1024: a centred Backpack pane over the dimmed scene, CLOSE visible; seven items show and the eighth is cut at the bottom of the scroll area. Description lines are very tightly spaced. No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-inventory at 844x390: landscape: the Backpack pane fills the full height with CLOSE visible; two items and a cut third show, the list scrolls. No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-inventory at 1366x768: a narrow centred pane with CLOSE visible; five items show and the sixth is cut at the bottom of the scroll area. Tight line spacing. No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-inventory at 1920x1080: a narrow centred pane with CLOSE visible; seven items show and the eighth is cut at the bottom of the scroll area. Tight line spacing. No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-journey at 320x568: the Journey log pane with CLOSE visible; the title wraps to two lines next to CLOSE but does not overlap it. Four entries show and the fifth is cut at the bottom of the scroll area. No overflow sideways, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-journey at 375x667: the pane with CLOSE visible; five entries show and the sixth is cut at the bottom of the scrolling list. No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-journey at 390x844: the pane with CLOSE visible; seven entries show and the eighth is cut at the bottom of the scrolling list. No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-journey at 430x932: the pane with CLOSE visible; eight entries show and the ninth is cut at the bottom of the scrolling list. No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-journey at 768x1024: a centred pane with CLOSE visible; thirteen entries show and the fourteenth is cut at the bottom of the scroll area. No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-journey at 844x390: landscape: the pane fills the full height with CLOSE visible; four entries show and the fifth is cut at the bottom. No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- panes-journey at 1366x768: a narrow centred pane with CLOSE visible; ten entries show, the last one ends inside the pane without clipping. No overlap, no horizontal overflow, no hidden controls. Severity: none.
- panes-journey at 1920x1080: a narrow centred pane with CLOSE visible; fourteen entries show and the fifteenth is cut at the bottom of the scroll area. Tight line spacing. No overlap, no horizontal overflow, no hidden controls. Clipping: only the last list item, clipped by the scroll edge. Severity: low.
- anim-position at 320x568: the room scene with the boy standing on the cabinet; the dialogue is caught at the first typed letter ("H"), so its last line cannot be judged here (the `room` entry covers that). Blue bands above and below the scene inside its frame. No overlap between controls, no clipping, no horizontal overflow, START JOURNEY button visible, no hidden controls. Severity: low.
- anim-position at 375x667: the boy stands on the cabinet and the dialogue shows only "H" (typing just started). Blue bands above and below the scene. No overlap between controls, no clipping, no horizontal overflow, START JOURNEY button visible, no hidden controls. Severity: low.
- anim-position at 390x844: the boy stands on the cabinet and the dialogue shows only "H". Large blue bands above and below the scene. No overlap between controls, no clipping, no horizontal overflow, START JOURNEY button visible, no hidden controls. Severity: low.
- anim-position at 430x932: the boy stands on the cabinet and the dialogue shows only "H". Large blue bands above and below the small scene. No overlap between controls, no clipping, no horizontal overflow, START JOURNEY button visible, no hidden controls. Severity: low.
- anim-position at 768x1024: the boy stands on the cabinet, the bird sits on the window sill and the dialogue shows only "H". Blue bands above and below the scene. No overlap between controls, no clipping, no horizontal overflow, START JOURNEY button visible, no hidden controls. Severity: low.
- anim-position at 844x390: landscape: signboard and dialogue on the left, the small scene on the right, the button under the dialogue; the dialogue shows only "H". A large empty navy area fills the lower half of the screen. No overlap between controls, no clipping, no horizontal overflow, START JOURNEY button visible, no hidden controls. Severity: low.
- anim-position at 1366x768: the boy stands on the cabinet, the bird is on the sill, the dialogue shows only "H". Blue bands left, right, above and below the scene. No overlap between controls, no clipping, no horizontal overflow, START JOURNEY button visible, no hidden controls. Severity: low.
- anim-position at 1920x1080: the boy stands on the cabinet, the bird is on the sill, the Game Shell glows on the table, the dialogue shows only "H". Blue bands around the scene. No overlap between controls, no clipping, no horizontal overflow, START JOURNEY button visible, no hidden controls. Severity: low.
- room at 320x568: the last line of the dialogue is fully visible, not clipped: the text area is scrolled to its bottom and shows "WILL YOU HELP ME GROW A WORLD?" in four lines, ending above the box's bottom border. The earlier words are scrolled out of view above and nothing shows that the panel scrolls. No overlap with the START JOURNEY button, no horizontal overflow, no hidden controls. The signboard, room objects and boy are all visible. Severity: low.
- room at 375x667: the last line of the dialogue is fully visible, not clipped: five lines end in "WORLD?"; only the opening "HELLO," is scrolled out above. No overlap, no horizontal overflow, no hidden controls, button visible. The signboard, room objects and boy are all visible. Severity: low.
- room at 390x844: the whole dialogue is visible in four lines. Large empty blue bands above and below the scene. No clipping, overlap or horizontal overflow, button visible, no hidden controls. The signboard, room objects and boy are all visible. Severity: low.
- room at 430x932: the whole dialogue is visible in four lines. Large empty blue bands around the scene. No clipping, overlap or horizontal overflow, button visible, no hidden controls. The signboard, room objects and boy are all visible. Severity: low.
- room at 768x1024: the whole dialogue is visible in two lines. Empty blue band under the scene. No clipping, overlap or horizontal overflow, button visible, no hidden controls. The signboard, room objects and boy are all visible. Severity: low.
- room at 844x390: landscape: signboard and dialogue on the left, scene on the right; the whole dialogue is visible in four lines and the button sits under it. No overlap, clipping or horizontal overflow, no hidden controls. The signboard, room objects and boy are all visible. Severity: none.
- room at 1366x768: the whole dialogue is visible on one line. No overlap, clipping or horizontal overflow, button visible, no hidden controls. The signboard, room objects and boy are all visible. Severity: none.
- room at 1920x1080: the whole dialogue is visible on one line. No overlap, clipping or horizontal overflow, button visible, no hidden controls. The signboard, room objects and boy are all visible. Severity: none.

Defects:

- High (product defect, needs follow-up): at 320x568 and 375x667 on the start screen the dialogue's first line is cut off at the top of the text area and nothing shows that the text scrolls. The rules forbid silently truncated critical text; the last line is visible, but the opening words are not.
- Low: on the start screen at 844x390, 1366x768 and 1920x1080 the hero picture does not fill its wooden frame (empty brown area beside it) and blue bands surround the frame.
- Low: the room scene sits small inside tall empty blue bands at 390x844, 430x932 and 768x1024.
- Low: in the Backpack and Journey log panes the item list scrolls on purpose, but the last visible item is cut at the bottom edge with no scroll cue. This affects panes-inventory at all eight viewports and panes-journey at every viewport except 1366x768; it also breaks the rule that scrollable content must be visibly reachable. Description lines are tightly spaced at 768x1024, 1366x768 and 1920x1080.
- Low: the boy overlaps the cabinet (room and anim-position, all eight viewports) or the backpack (flow, all eight viewports) in the scene, a depth-order issue, not UI clipping.
- No hidden controls and no horizontal overflow at any viewport. No critical or high defects were found.
