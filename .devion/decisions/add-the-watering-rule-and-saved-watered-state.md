## Decision record: saved watered state for the garden sprout

**Context:** Watering a sprout planted in the garden must be remembered across sessions, and the boy's first watering line must reach the journal only once. Existing version 2 saves have no watered value.

**Decision:** Add a watered value to the saved game state and keep the save at version 2. A missing value loads as not watered. The watering rule applies only when a seed is planted in the garden. The first watering sets the value, returns the first line and records it in the journal. Later waterings return a short repeat line and change neither state nor journal.

**Consequences:** Existing saves keep loading without a migration step. Code and tests that build or compare the full state must account for the new value. The saved value, not the journal contents, determines whether the sprout has already been watered.