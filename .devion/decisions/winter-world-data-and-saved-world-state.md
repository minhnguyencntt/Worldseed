# ADR: Winter room definition and world in saved state

## Context
The game has had a single room. The player ideas add a second world, the winter room, with its own walk grid, spawn, door and inspectable objects. The saved game state does not record which world the boy is in, so a reload would always put the boy back in the first room.

## Decision
- Add the winter room as a data definition in `room/rooms/winterRoom.ts`, using the same room type as the first room. It holds the walk grid, spawn, door and the inspectable tree, snowman and presents with short lines.
- Extend the saved state in `gameState.ts` and `types.ts` with the current world id and the boy's position. The world id is optional on load and defaults to the room, so old saves still load. Unknown values also fall back to the room.
- START OVER resets the state to the room at its spawn.

## Consequences
- Reloading restores the world and the position.
- Old saves keep working with no migration step.
- Later worlds can be added as more room definitions plus a world id, without changing the save format again.
- Anything that reads the saved state must now handle a world id.