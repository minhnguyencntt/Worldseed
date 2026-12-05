# Decision: Saved quest chain with a single reward rule

## Context
Three steps (water the planted seed: 2 coins; take the map from under the bed into the backpack: 3 coins; ask the neighbour about the long road: 3 coins) must each pay exactly once. This includes steps done out of order and steps already done in older saves.

## Decision
- `room/quests.ts` owns the quest definitions and one idempotent reward rule.
- The saved game state records which quest rewards have been paid.
- Completion is derived from existing game state. The same rule runs after actions and on load, adding the reward and marking it paid together.
- Older saves without the quest record are treated as having nothing paid, so their completed steps are paid on first load. The paid record must persist so later loads add nothing.
- START OVER resets the quest record along with the rest of the game state.

## Consequences
- Repeated actions and reloads cannot pay twice.
- Older saves remain loadable and receive the coins they are owed once.
- The saved data model gains quest data, so tests and save seeds that expect the old state or purse values may need updating.
- Each quest's completion condition must stay derivable from saved state, even after later actions change that state.