# Decision: Generic usable items and a saved patch

## Context
The game needs items that can be used in particular places, starting with one seed and a patch to plant it in. The effect of using an item must survive save and load, and saves made before this change must keep loading.

## Decision
- Describe each usable item with one small definition: short description, where it can be used, effect and not-here line.
- Using an item where it fits applies the effect and removes exactly one copy. Using it elsewhere changes nothing and returns the boy's line.
- A new or reset game starts with one seed and an unplanted patch.
- The new patch field is optional in the save. When it is missing, the patch loads as empty and the saved inventory is left as it is.

## Consequences
- A new usable item can be added through a definition, though a new kind of effect still needs code and possibly saved state.
- Old saves need no migration step, but they do not receive the starting seed unless the game is reset.
- Code that reads the patch must treat a missing value as empty.
- Tests that assume an empty starting inventory must be updated.