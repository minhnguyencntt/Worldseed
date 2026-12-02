# ADR: Versioned game state store

## Context
The room game needs its progress to survive a reload. That means the started flag, current screen, player position and facing, dialogue line, looted items, inventory and journal. Saved data may be missing, from an older version, or corrupt, and the game must never crash on it.

## Decision
Add one module, `game/frontend/src/room/gameState.ts`, as the only owner of persisted game state. It holds a `version` field with the state. It has one `load` function, a save-on-change mechanism and a `reset` function. On missing, old-version, unparsable or wrongly-shaped data, `load` returns a fresh game instead of throwing. Storage is injected, with localStorage as the default. Scenes and UI read and write state only through this module.

## Consequences
- There is a single place to change when the state shape changes. Bump the version then, and old saves fall back to a fresh game. No migration code is needed for now.
- Players lose progress when the version is bumped. This is accepted at this stage.
- Tests can use a fake storage, so they do not depend on the browser.
- Storage errors are swallowed so that play continues without saving.