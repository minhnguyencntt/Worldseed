## Decision: save whether the Backpack has been opened

**Context:** A new player must be led to the seed in the Backpack until they first open it or plant the seed. The hint must stay gone after a reload and in every place, return after Start over, and older saves lack any record of it.

**Decision:** Add one backpack-opened flag to the saved game state, with save repair supplying a value when it is missing. Marker visibility is derived from this flag, whether the seed is held and whether the soil patch is empty. Marker visibility itself is not saved.

**Consequences:**
- Older saves still load. One that still holds the seed with an empty soil patch may show the marker until the Backpack is opened, if repair defaults the flag to false.
- Planting hides the marker through the derived condition.
- Start over must reset the flag with the rest of the state.
- Changes to the seed or soil patch state must keep the marker condition correct.