import { describe, expect, it } from 'vitest';
import { exitAt, exitLabelAt, exitLabelFor } from './exitLabels';
import { gardenRoom } from '../room/rooms/gardenRoom';
import { winterRoom } from '../room/rooms/winterRoom';
import type { Point } from '../room/types';

/**
 * The name of a door or gate on an outdoor screen (winter garden, home garden, village).
 * It is shown as live text when the player taps or hovers over the exit, or when the boy walks
 * to it. The name always belongs to the exit it is shown for: the door says "door", a gate says
 * "gate", and the screen without a door has no door name at all.
 *
 * The tap zones are the same ones the scenes use (see exitHitAreas.test.ts):
 * - the cottage door on the winter and home gardens;
 * - the gate at the bottom centre of the winter and home gardens (x 144-176, y 160-180);
 * - the village gate at x=300, y=100 (x 290-310, y 90-108).
 */

const DOOR_NAME = 'Cottage door';
const VILLAGE_GATE_NAME = 'Village gate';
const WINTER_GATE_NAME = 'Winter Gate';

/** Tap points on the drawn door and its step, per outdoor screen with a cottage door. */
const doorPoints: Array<[string, 'winter' | 'garden', Point[]]> = [
  [
    'winter garden',
    'winter',
    [
      { x: 160, y: 85 },
      { x: 152, y: 72 },
      { x: 168, y: 98 },
      { x: 160, y: 102 },
    ],
  ],
  [
    'home garden',
    'garden',
    [
      { x: 161, y: 85 },
      { x: 152, y: 72 },
      { x: 170, y: 98 },
      { x: 161, y: 102 },
    ],
  ],
];

const gatePoints: Array<[string, 'winter' | 'garden' | 'village', Point[]]> = [
  [
    'winter garden',
    'winter',
    [
      { x: 160, y: 170 },
      { x: 150, y: 170 },
      { x: 170, y: 170 },
      { x: 160, y: 162 },
    ],
  ],
  [
    'home garden',
    'garden',
    [
      { x: 160, y: 170 },
      { x: 150, y: 170 },
      { x: 170, y: 170 },
      { x: 160, y: 162 },
    ],
  ],
  [
    'village',
    'village',
    [
      { x: 300, y: 100 },
      { x: 292, y: 96 },
      { x: 308, y: 106 },
    ],
  ],
];

/** Ground next to the exits that is outside every exit's tap zone: no name is shown there. */
const groundPoints: Array<[string, 'winter' | 'garden' | 'village', Point[]]> = [
  [
    'winter garden',
    'winter',
    [
      { x: 160, y: 118 },
      { x: 150, y: 125 },
      { x: 160, y: 152 },
    ],
  ],
  [
    'home garden',
    'garden',
    [
      { x: 161, y: 118 },
      { x: 150, y: 125 },
      { x: 160, y: 152 },
    ],
  ],
  [
    'village',
    'village',
    [
      { x: 300, y: 80 },
      { x: 300, y: 124 },
      { x: 272, y: 100 },
    ],
  ],
];

describe('exit names', () => {
  it('names the cottage door "Cottage door" on both gardens', () => {
    expect(exitLabelFor('winter', 'door')).toBe(DOOR_NAME);
    expect(exitLabelFor('garden', 'door')).toBe(DOOR_NAME);
  });

  it('names the gate on the gardens as the way to the village', () => {
    expect(exitLabelFor('winter', 'gate')).toBe(VILLAGE_GATE_NAME);
    expect(exitLabelFor('garden', 'gate')).toBe(VILLAGE_GATE_NAME);
  });

  it('names the village gate as the winter gate', () => {
    expect(exitLabelFor('village', 'gate')).toBe(WINTER_GATE_NAME);
  });

  it('has no door on the village screen', () => {
    expect(exitLabelFor('village', 'door')).toBeNull();
  });
});

describe('exit under a point', () => {
  it.each(doorPoints)('finds the cottage door on the %s', (_name, screen, points) => {
    for (const p of points) expect(exitAt(screen, p), `${p.x},${p.y}`).toBe('door');
  });

  it.each(gatePoints)('finds the gate on the %s', (_name, screen, points) => {
    for (const p of points) expect(exitAt(screen, p), `${p.x},${p.y}`).toBe('gate');
  });

  it.each(groundPoints)('finds no exit on the ground of the %s', (_name, screen, points) => {
    for (const p of points) expect(exitAt(screen, p), `${p.x},${p.y}`).toBeNull();
  });

  it('keeps the door and the gate apart on the gardens', () => {
    expect(exitAt('winter', { x: 160, y: 85 })).toBe('door');
    expect(exitAt('winter', { x: 160, y: 170 })).toBe('gate');
    expect(exitAt('garden', { x: 161, y: 85 })).toBe('door');
    expect(exitAt('garden', { x: 160, y: 170 })).toBe('gate');
  });
});

describe('live text for a tap or a hover', () => {
  it.each(doorPoints)('shows the door name over the %s door', (_name, screen, points) => {
    for (const p of points) expect(exitLabelAt(screen, p), `${p.x},${p.y}`).toBe(DOOR_NAME);
  });

  it.each(gatePoints)('shows the gate name over the %s gate', (_name, screen, points) => {
    for (const p of points) {
      const expected = screen === 'village' ? WINTER_GATE_NAME : VILLAGE_GATE_NAME;
      expect(exitLabelAt(screen, p), `${p.x},${p.y}`).toBe(expected);
    }
  });

  it.each(groundPoints)('shows no name on the ground of the %s', (_name, screen, points) => {
    for (const p of points) expect(exitLabelAt(screen, p), `${p.x},${p.y}`).toBeNull();
  });

  it('shows the same name for the boy walking to an exit as for the player tapping it', () => {
    expect(exitLabelFor('winter', 'door')).toBe(exitLabelAt('winter', { x: 160, y: 85 }));
    expect(exitLabelFor('winter', 'gate')).toBe(exitLabelAt('winter', { x: 160, y: 170 }));
    expect(exitLabelFor('village', 'gate')).toBe(exitLabelAt('village', { x: 300, y: 100 }));
  });

  it('never gives the door the gate name or the gate the door name', () => {
    for (const screen of ['winter', 'garden', 'village'] as const) {
      const gate = exitLabelFor(screen, 'gate');
      expect(gate).not.toBeNull();
      expect(gate).not.toBe(DOOR_NAME);
      expect(gate?.toLowerCase()).toContain('gate');
    }
    for (const screen of ['winter', 'garden'] as const) {
      expect(exitLabelFor(screen, 'door')?.toLowerCase()).toContain('door');
      expect(exitLabelFor(screen, 'door')).not.toBe(exitLabelFor(screen, 'gate'));
    }
  });
});

describe('door position', () => {
  it('uses the cottage door position of each garden room', () => {
    const winterDoor = winterRoom.objects.find((o) => o.id === 'door')?.position;
    const gardenDoor = gardenRoom.objects.find((o) => o.id === 'door' || o.id === 'cottage-door')?.position;
    expect(winterDoor).toBeDefined();
    expect(gardenDoor).toBeDefined();
    expect(exitLabelAt('winter', winterDoor!)).toBe(DOOR_NAME);
    expect(exitLabelAt('garden', gardenDoor!)).toBe(DOOR_NAME);
  });
});
