# Decision record: saved weather turn for the home garden

## Context
Each LOOK OUTSIDE of the home garden must give a deterministic result that alternates between rain and sun, starting with rain, and must continue correctly after a reload. Older saves have no weather value.

## Decision
Store the weather turn in the saved game state and derive each result from it with a deterministic rule, using no randomness or clock. A missing value in an older save defaults to the state in which the next look is rainy, the same as a new or reset game. Winter looks do not advance the turn.

## Consequences
- The sequence survives reloads and is repeatable in tests.
- Older saves keep loading and start with rain.
- The saved state shape gains a value, so tests and specs that expect the old shape must be updated.
- Any later change to weather must keep the default for saves without the value.