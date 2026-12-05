# Decision: opening the window as a room interaction

## Context
The window in the boy's room must be openable. Each opening returns the boy's line, but the journal records it only once, including after a reload. Existing version 2 saves must still load, and inspect, search, loot and the blue feather must not change.

## Decision
Add opening as its own room interaction, following the existing lookUnder pattern: the room definition declares what the window supports and its line, and the interaction logic applies it to the game state. Opening is kept separate from search and loot. Any new saved field needed to remember the first opening is optional, a missing value means not yet opened, and the save version stays at 2.

## Consequences
- Existing saves load without a migration.
- Repeated openings, before or after a reload, return the line without adding another journal entry.
- Opening never changes loot state or the inventory.
- Code that reads any new field must handle its absence.
- This ticket provides only the game logic; any control or art for the open window has to call or reflect it separately.