# Decision: track the bed's map separately from its coin

## Context
The bed gains a LOOK UNDER action that gives one map, once. The bed already has coin loot, and existing version 2 saves must keep loading, including those where the coin was already taken.

## Decision
Store whether the map was taken as its own saved state, independent of the coin loot state. Keep the save version at 2 and treat missing map state as not taken. Add the map as an item with its own icon, and offer LOOK UNDER on the bed only.

## Consequences
- The coin and the map can each be taken once, in either order.
- Old version 2 saves load without a migration, and their players can still find the map.
- The loader and its validation must accept saves both with and without the new state.
- Tests that assume the bed's previous actions or the previous saved state shape need updating.