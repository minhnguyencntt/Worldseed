# Context

## Purpose

UNKNOWN

## Architecture

UNKNOWN

## Components

- `game/frontend/src/phaser/boyWalk.ts`: boy walk logic. Exports `stepTowards` (moves x toward a target at 60 px/s, never past it), `chooseWalkAnimation` (picks walk-left, walk-right or idle from distance to target), and `createBoyWalkController` (holds a target, advances x each `update(dtMs)`, calls `onArrive` once when within 4 px of the target, and drops arrival for replaced targets).

## Domains

- Boy walking: walk speed 60 px per second; arrival distance 4 px; a boy reaches a target at most once per target; a replaced target never reports arrival.

## Features

UNKNOWN

## Scan meta

UNKNOWN

## Unknowns

- Purpose, architecture, entry points and features are not shown by this case's changes.
- `ARRIVE_DISTANCE_PX` and `ARRIVAL_PX` both equal 4 in `boyWalk.ts`; whether they are meant to stay separate is not shown.
- Scan meta has not been set by a scan.
