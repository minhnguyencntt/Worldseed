## ADR: Save the neighbour's road answer in the journal

### Context
The player can ask the neighbour about the long road. The answer must be kept in the saved journal exactly once, and existing version 2 saves must still load with their progress.

### Decision
Add the ask-about-the-road rule to the game logic, following the watering rule. The rule always returns the answer and records the journal entry only if it is not already recorded. Any addition to the saved state is backward compatible: it has a safe default when missing, and the save version is not raised in a way that rejects or resets version 2 saves.

### Consequences
- Repeated calls are idempotent for saved state while still returning the answer.
- Older saves load as not having asked the neighbour, with no separate migration step.
- Loading and validation must tolerate the new data being absent.
- Tests that assert the exact shape of new-game or saved state may need updating, so the whole vitest suite must be run.
- Showing the conversation and the journal entry on screen is outside this ticket.