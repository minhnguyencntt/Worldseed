# ADR: Green Forest state in the version 2 save

## Context
The Green Forest adds a screen, a collectible seed bag and a path that opens only when the boy has the map and has asked the neighbour about the long road. Existing version 2 saves must keep loading.

## Decision
- Extend the version 2 save instead of bumping the version. New fields are optional and default to false or not taken.
- The forest is a new saved `screen` value.
- Whether the green path is open is derived from saved facts, not stored on its own. Those facts must survive the map being used later.
- The seed bag has its own item id, can be collected once and has no USE action.

## Consequences
- Old saves load unchanged, with no migration step.
- Every reader of `screen` and item ids must handle the forest and the seed bag.
- A save made on the forest screen may not load in an older build that does not know that screen.
- Later changes that remove or rename these fields will need an explicit migration.