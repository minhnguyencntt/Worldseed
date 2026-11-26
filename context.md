# Context

## Purpose

UNKNOWN

## Architecture

UNKNOWN

## Components

- `game/frontend/src/phaser/boyWalk.ts`: boy walk logic. Exports `WALK_SPEED_PX_PER_S` (60) and `ARRIVAL_PX` (4), `stepTowards` (moves x toward a target at 60 px/s, never past it), `chooseWalkAnimation` (picks walk-left, walk-right or idle from distance to target, using `ARRIVAL_PX`), and `createBoyWalkController` (holds a target, advances x each `update(dtMs)`, calls `onArrive` once when within 4 px of the target, and drops arrival for replaced targets).
- `game/frontend/src/phaser/input.ts`: input layer for scene objects. Handles focus, hover and click. An object click calls the optional `WalkDriver` (`select(id, bounds)` with the object's canvas bounds, then `setTarget(position.x)`, then `start()`) and does not emit `objectClick`; the emit happens on arrival in `BootScene`. The camera argument defaults to scroll 0,0 and zoom 1.
- `game/frontend/src/phaser/BootScene.ts`: Phaser scene. Holds the boy's walk state (pending clicked id, bounds captured at click, walking flag, x) and implements `update()`, which advances the walk each frame. On arrival at the pending id it emits `objectClick` with `id` and the captured bounds, then plays the boy's `interact` animation, returning to `idle` when that animation completes. Walk state is cleared on shutdown.
- `game/frontend/src/phaser/boyWalkController.ts`: boy walk controller. Exports `WALK_SPEED_PX_PER_S` (60), `ARRIVAL_PX` (4), `stepTowards`, and `createBoyWalkController`, whose `update(boyX, deltaMs)` returns `{ x, arrivedId }` and reports arrival once within `ARRIVAL_PX`.

## Domains

- Boy walking: walk speed 60 px per second; arrival distance 4 px; a boy reaches a target at most once per target; a replaced target never reports arrival; clicking an object sets the walk target to that object's `position.x` and starts the walk; `objectClick` is emitted once on arrival, with the clicked id and the bounds captured at click, before the boy's `interact` animation plays; the boy returns to `idle` when `interact` completes; a target replaced before arrival never emits `objectClick`.

## Features

UNKNOWN

## Scan meta

UNKNOWN

## Unknowns

- Purpose, architecture, entry points and features are not shown by this case's changes.
- Scan meta has not been set by a scan.
