# ADR: Saved state for planting the seed in the pot

## Context
The player has a single seed, which could be planted in the garden patch. The pot is now an alternative place, and the choice must survive save and load. Existing saves have no pot field.

## Decision
Extend the saved game state with a field recording whether the pot is planted, alongside the existing garden planting state. A missing field loads as an empty pot, and existing garden data is kept unchanged. The planting rule lives in the game logic: it requires the seed, consumes it and marks only the chosen place. New game and START OVER give an empty pot and garden patch, with the seed back as it is in the initial game.

## Consequences
- Old saves keep loading without losing a garden sprout.
- With only one seed, planting in one place rules out the other until START OVER.
- Loading, reset and any tests that assert the new-game state must account for the new field.
- Showing the planted pot on screen depends on this state and is outside this ticket's scope.