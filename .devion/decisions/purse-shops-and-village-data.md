# ADR: Purse amount, shops and village screen as game data

## Context
Coins were stored as plain 'coins' inventory items, so they could not be priced, spent or counted cheaply. The game also has only one saved screen (the room), and the new village and winter gate need a place in the data model.

## Decision
- Add a numeric `purse` to the game state. Looting a coin find adds its amount to the purse and adds no inventory item.
- Loading an old save converts any 'coins' items into purse amount, so no coins are lost. Reset sets the purse to 0 and the screen to the room.
- Add `shops.ts` with priced goods and a single checked `buy` function: it refuses and changes nothing when the purse is too small, otherwise it spends the coins and adds the item to the inventory.
- Widen the saved screen type so it can be 'room' or 'village'.
- Add the village room (walk grid and winter gate object) and the winter room as room data files, next to the boy's room, following the existing room data shape.

## Consequences
- Old saves keep working through a one-time migration on load; the save format gains a `purse` field.
- Spending and shopping rules live in one place and are covered by unit tests.
- Later tickets (shop UI, village scene, gate interaction) can build on this data without changing the state model again.
- Code that read 'coins' inventory items must use the purse instead.