# ADR: Green Forest as its own saved screen

## Context
The player needs a small walkable Green Forest, linked to the Home Garden, whose position and picked-up seed bag survive a reload.

## Decision
Add the forest as its own scene (`ForestScene.ts`) with its layout in `room/forestRoom.ts`, following the winter or village pattern. Extend the saved state with a `forest` screen value and a record that the seed bag was taken. The bag goes into the existing backpack.

## Consequences
- Screen routing in `main.ts` and save loading must accept the new screen.
- Existing saves must still load, with the bag treated as not taken.
- The scene must clean up its overlays and listeners on leaving.
- The new screen needs its own scene tests and small-viewport checks.