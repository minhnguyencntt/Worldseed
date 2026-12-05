## Decision: Persist the green mark discovery in the saved game

**Context:** Following the green mark must record the discovery and add its Journey Log note exactly once, across save and reload. Saves made before this change have no record of it and must still load.

**Decision:** Record the discovery in the saved game state as an additive value, where a missing value means not followed. Do not make older saves invalid. The mark interaction checks this value before recording the discovery and adding the note, and updates both in the same state change.

**Consequences:** Older saves remain loadable, and following the mark again does not duplicate the note. The saved state shape grows, so load validation and any tests that expect the exact old shape must allow for the new value.