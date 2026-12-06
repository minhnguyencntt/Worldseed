# ADR: Rule-based room visitor module

## Context
The visit game needs a visitor that tries room objects and keeps a diary, without any outside service.

## Decision
Add a separate module, `game/frontend/src/room/visitor.ts`, that holds the choice rules and diary entries. It is deterministic and free of DOM and Phaser code. It reads objects, actions and items from the existing game data, resolves each attempt through the existing room interaction functions, and stops within 12 actions.

## Consequences
- The visitor can be tested with Vitest alone and gives repeatable results.
- Game rules stay in the room interaction code, so the visitor cannot invent objects or items.
- Its choices and remarks follow fixed rules, so they vary little between visits.
- Showing the diary on screen is outside this ticket.