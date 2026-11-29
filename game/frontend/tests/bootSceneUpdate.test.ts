import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BootScene } from '../src/phaser/BootScene';
import { play } from '../src/runtime/sfx';
import { useUiStore } from '../src/store/uiStore';

// Unit test for UNIT-880 (REQ-428): BootScene.update drives the footstep stepper.
// Real code runs: BootScene.update, walkTo, boyWalk and the stepper. The external dependencies are the
// sound manager (the sfx play entry point, mocked so only the requested step ids are observed) and the
// Phaser runtime (a minimal fake scene base, since no canvas or game loop runs in a unit test).

// The sound manager is a fake: play is a spy that records each requested sound id.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

// Phaser is a browser canvas runtime; BootScene only needs a Scene base class with an events emitter at construction.
vi.mock('phaser', () => ({
  default: {
    Scene: class {
      events = { once: vi.fn(), on: vi.fn(), off: vi.fn() };
    },
    Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
  },
}));

const FRAME_MS = 100;
const TARGET_X = 300;
const playMock = vi.mocked(play);

// The sound ids the stepper requested through sfx play, in order.
function playedIds(): string[] {
  return playMock.mock.calls.map(([id]) => id as string);
}

// Runs one fixed-delta frame through the real BootScene update.
function frame(boot: BootScene): void {
  boot.update(0, FRAME_MS);
}

beforeEach(() => {
  playMock.mockClear();
  useUiStore.setState({ soundEnabled: true });
});

describe('BootScene update drives the step sounds', () => {
  it('new: update alternates steps', () => {
    // Given a BootScene with sound on and the boy at x 0
    const boot = new BootScene();
    boot.x = 0;

    // When the boy is sent to a walk target and update runs at a fixed 100 ms delta until five steps play
    boot.walkTo(TARGET_X);
    let guard = 0;
    while (playedIds().length < 5 && guard < 500) {
      frame(boot);
      guard += 1;
    }

    // Then the steps alternate step-a, step-b (the sfx-step-a and sfx-step-b sounds), and the boy is still walking
    expect(playedIds()).toEqual(['step-a', 'step-b', 'step-a', 'step-b', 'step-a']);
    expect(boot.x).toBeLessThan(TARGET_X);
  });

  it('new: update stops steps after arrival', () => {
    // Given a BootScene with sound on and a walk to x 300 run through update until the boy arrives
    const boot = new BootScene();
    boot.x = 0;
    boot.walkTo(TARGET_X);
    let guard = 0;
    while (boot.x !== TARGET_X && guard < 500) {
      frame(boot);
      guard += 1;
    }
    expect(boot.x).toBe(TARGET_X);
    const playsAtArrival = playedIds().length;
    expect(playsAtArrival).toBeGreaterThan(0);

    // When update keeps running after the boy has arrived
    for (let i = 0; i < 20; i += 1) frame(boot);

    // Then no further step sound plays and the alternation still holds
    expect(playedIds()).toHaveLength(playsAtArrival);
    const ids = playedIds();
    ids.forEach((id, index) => expect(id).toBe(index % 2 === 0 ? 'step-a' : 'step-b'));
  });

  it('new: update plays no steps while muted', () => {
    // Given the player has muted sound and the boy is at x 0
    useUiStore.setState({ soundEnabled: false });
    const boot = new BootScene();
    boot.x = 0;

    // When the boy walks to x 300 through BootScene update until he arrives
    boot.walkTo(TARGET_X);
    let guard = 0;
    while (boot.x !== TARGET_X && guard < 500) {
      frame(boot);
      guard += 1;
    }

    // Then the boy arrives, and no step sound is played at all
    expect(boot.x).toBe(TARGET_X);
    expect(playMock).not.toHaveBeenCalled();
  });
});
