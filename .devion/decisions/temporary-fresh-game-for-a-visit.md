# Decision: a visit game is a separate in-memory session

## Context
A visit needs a fresh, playable game in the room. Nothing done during it may read from or write to the player's saved game in browser storage.

## Decision
Add a module, `game/frontend/src/room/visitSession.ts`, that creates a fresh started game using the existing state store with its own in-memory storage. Code that acts on a visit receives that store explicitly. The saved data format and the normal game's persistence stay as they are. We do not back up and restore browser storage around a visit, and we do not add a second state implementation.

## Consequences
- The player's save is isolated by construction, including if the page closes during a visit.
- Visit progress is lost on reload or when the session is discarded.
- Normal and visit games share the same rules and state logic.
- Interaction and quest code must use the store it is given. Any later code that reaches browser storage directly would break the isolation, so the isolation tests need to cover new kinds of state change.