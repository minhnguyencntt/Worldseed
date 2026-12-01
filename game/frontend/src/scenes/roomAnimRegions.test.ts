import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import birdData from '../art/room/bird.json';
import glowData from '../art/room/shell-glow.json';
import boyData from '../art/boy/boy-idle.json';
import { createRoomAnimations } from './roomAnimations';

// The e2e check captures the bird and Game Shell glow regions of the room canvas and demands
// they are identical over time under reduced motion. Nothing else that can move may sit in
// those regions, or the capture changes even though the effect sprites are still.

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function fakeScene() {
  const sprites: { x: number; y: number; key: string }[] = [];
  const scene = {
    anims: { exists: () => true, create: () => {}, generateFrameNumbers: () => [] },
    add: {
      sprite(x: number, y: number, key: string) {
        const s = { x, y, key, setOrigin: () => s, play: () => s };
        sprites.push(s);
        return s;
      },
    },
  };
  return { scene, sprites };
}

function rect(x: number, y: number, w: number, h: number): Rect {
  // Bottom-centre anchored sprites, as in RoomScene and roomAnimations.
  return { left: x - w / 2, right: x + w / 2, top: y - h, bottom: y };
}

const overlaps = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

describe('bird and glow regions under reduced motion', () => {
  const { scene, sprites } = fakeScene();
  createRoomAnimations(scene as never, true);
  const bird = sprites.find((s) => s.key === 'bird')!;
  const glow = sprites.find((s) => s.key === 'shell-glow')!;

  const src = readFileSync(resolve(__dirname, 'RoomScene.ts'), 'utf8');
  const m = src.match(/BOY_START\s*=\s*\{\s*x:\s*(\d+),\s*y:\s*(\d+)\s*\}/);
  const boy = rect(Number(m![1]), Number(m![2]), boyData.frameWidth, boyData.frameHeight);

  it('the boy at his spawn does not cover the bird region', () => {
    expect(overlaps(rect(bird.x, bird.y, birdData.frameWidth, birdData.frameHeight), boy)).toBe(false);
  });

  it('the boy at his spawn does not cover the Game Shell glow region', () => {
    expect(overlaps(rect(glow.x, glow.y, glowData.frameWidth, glowData.frameHeight), boy)).toBe(false);
  });
});
