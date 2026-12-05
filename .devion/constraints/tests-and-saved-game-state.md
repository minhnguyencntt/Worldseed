# Tests and saved game state

Rules learned from checks that failed and were repaired.

- When a ticket changes new-game state, loot contents, a tap zone or a prop position, search all `*.test.ts` and `e2e/*.spec.ts` files for the old values and affected coordinates, update them in the same ticket, and run the whole `npx vitest run` suite in `game/frontend`, not only the ticket's tests.
- In Playwright specs, seed a save that `loadState` accepts, with every precondition set (`version: 2`, `started: true`, `screen`, `position`, `facing`, and flags such as `doorUnlocked`), never click 'Start adventure' after seeding or reloading a started save, and set `test.use({ hasTouch: true })` in any spec that taps with the touchscreen.
- When adding a view or button inside an existing pane (such as the Backpack) that reuses a `data-action` like `close`, even if it stays hidden in the DOM, give it a distinct accessible name, search `e2e/*.spec.ts` for selectors that would now match both, target each with `getByRole(..., { name })`, and run those specs in the same ticket.
- In Playwright specs that sample or tap points on the game canvas, clamp every point to the visible viewport first, because the canvas can extend off-screen (for example to y=-4 in the room at 568x320).
