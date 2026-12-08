## ADR: Save the ranger handover and the 'Find the green mark' step

**Context:** The ranger must take three carrots and give a compass only once, and the next Journey log step must survive save and reload. Existing saves do not have this information.

**Decision:** Extend the saved game state with what is needed to record the completed handover, using the existing state, item and quest structures. Record the handover explicitly rather than inferring it from the carrot count or backpack contents. Apply the carrot removal, compass grant and handover record in one state update. Missing fields in older saves default to 'not handed over'. 'Find the green mark' becomes current after the handover, has no coin reward and has no completion condition yet.

**Consequences:** Repeat talks cannot take or give anything again, and older saves keep loading. A later ticket must define how 'Find the green mark' is completed.