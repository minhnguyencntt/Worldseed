import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { createStepper, STEP_INTERVAL_S } from '../src/phaser/stepSounds';
import { play } from '../src/runtime/sfx';
import { useUiStore } from '../src/store/uiStore';
import { BootScene } from '../src/phaser/BootScene';
import { cancelBoyWalk } from '../src/phaser/boyWalk';

// Phaser is a browser canvas runtime; BootScene only needs the members its module-level code and update touch.
vi.mock('phaser', () => ({
  default: {
    Scene: class {},
    Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
    Cameras: { Scene2D: { Events: { FADE_OUT_COMPLETE: 'camerafadeoutcomplete' } } },
    Input: { Events: { POINTER_OVER: 'pointerover', POINTER_OUT: 'pointerout', POINTER_DOWN: 'pointerdown' } },
    Geom: { Rectangle: Object.assign(vi.fn(), { Contains: vi.fn() }) },
  },
}));

// Unit test for UNIT-869 (REQ-422): footstep sounds alternate step-a and step-b per step interval of walking time,
// reset to step-a, and stay silent while muted. The sfx play is a spy wrapping the real play; the sound manager
// (AudioContext) is a fake at the sound boundary. The stepper under test is the real product code.
vi.mock('../src/runtime/sfx', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/sfx')>();
  return { play: vi.fn(actual.play) };
});

const createBuffer = vi.fn((_channels: number, length: number) => ({
  getChannelData: () => new Float32Array(length),
}));
const createBufferSource = vi.fn(() => ({ buffer: null, connect: vi.fn(), start: vi.fn() }));

class FakeAudioContext {
  destination = {};
  createBuffer = createBuffer;
  createBufferSource = createBufferSource;
}

function playedIds(): unknown[] {
  return vi.mocked(play).mock.calls.map((call) => call[0]);
}

describe('stepper alternation', () => {
  beforeEach(() => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.mocked(play).mockClear();
    createBuffer.mockClear();
    createBufferSource.mockClear();
    useUiStore.setState({ soundEnabled: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('alternates step-a, step-b, step-a over three step intervals (Given a stepper, When advance(STEP_INTERVAL_S) is called three times, Then it plays step-a, step-b, step-a in order)', () => {
    const stepper = createStepper();

    stepper.advance(STEP_INTERVAL_S);
    stepper.advance(STEP_INTERVAL_S);
    stepper.advance(STEP_INTERVAL_S);

    expect(playedIds()).toEqual(['step-a', 'step-b', 'step-a']);
  });

  it('restarts at step-a after reset (Given two steps were played, When reset() is called and advance(STEP_INTERVAL_S) is called once, Then the last play is step-a)', () => {
    const stepper = createStepper();

    stepper.advance(STEP_INTERVAL_S);
    stepper.advance(STEP_INTERVAL_S);
    stepper.reset();
    stepper.advance(STEP_INTERVAL_S);

    expect(playedIds()).toEqual(['step-a', 'step-b', 'step-a']);
    expect(playedIds().at(-1)).toBe('step-a');
  });

  it('plays nothing for less than one step interval (Given a stepper that was reset, When advance is called with less than STEP_INTERVAL_S, Then no sound plays)', () => {
    const stepper = createStepper();

    stepper.advance(STEP_INTERVAL_S);
    stepper.reset();
    vi.mocked(play).mockClear();
    stepper.advance(STEP_INTERVAL_S / 2);

    expect(play).not.toHaveBeenCalled();
  });

  it('plays no sound through the sound manager while muted (Given soundEnabled is false, When advance(STEP_INTERVAL_S) is called three times, Then the sound manager is never asked to start a source)', () => {
    useUiStore.setState({ soundEnabled: false });
    const stepper = createStepper();

    stepper.advance(STEP_INTERVAL_S);
    stepper.advance(STEP_INTERVAL_S);
    stepper.advance(STEP_INTERVAL_S);

    expect(createBufferSource).not.toHaveBeenCalled();
  });
});

// Scene-level coverage for UNIT-892 (REQ-434, UNIT-889): BootScene.update drives the scene's stepper while the boy walks,
// stops it on arrival or cancel, and plays nothing while muted. Only the Phaser runtime and the AudioContext are faked.
describe('BootScene step sounds', () => {
  const FRAME_MS = 50;

  function runFrames(scene: BootScene, frames: number): void {
    for (let frame = 0; frame < frames; frame++) scene.update(0, FRAME_MS);
  }

  beforeEach(() => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.mocked(play).mockClear();
    createBuffer.mockClear();
    createBufferSource.mockClear();
    useUiStore.setState({ soundEnabled: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('alternates step-a and step-b while the boy walks (Given BootScene walking to x 1000, When update runs for 5 s of 50 ms frames, Then the played ids alternate starting with step-a)', () => {
    const scene = new BootScene();
    scene.walkTo(1000);

    runFrames(scene, 100);

    const ids = playedIds();
    expect(ids.length).toBeGreaterThanOrEqual(4);
    expect(ids).toEqual(ids.map((_, index) => (index % 2 === 0 ? 'step-a' : 'step-b')));
  });

  it('plays no step after the boy arrives (Given BootScene walking to x 60, When the walk arrives and update keeps running, Then no more sounds play)', () => {
    const scene = new BootScene();
    const onArrive = vi.fn();
    scene.walkTo(60, onArrive);

    runFrames(scene, 20);
    expect(onArrive).toHaveBeenCalledTimes(1);
    const playedBeforeIdle = playedIds().length;
    expect(playedBeforeIdle).toBeGreaterThan(0);

    runFrames(scene, 60);

    expect(playedIds()).toHaveLength(playedBeforeIdle);
  });

  it('plays no step after the walk is cancelled (Given BootScene walking to x 1000 with steps played, When the walk is cancelled and update keeps running, Then no more sounds play)', () => {
    const scene = new BootScene();
    scene.walkTo(1000);
    runFrames(scene, 40);
    const playedBeforeCancel = playedIds().length;
    expect(playedBeforeCancel).toBeGreaterThan(0);

    cancelBoyWalk(scene.session);
    runFrames(scene, 60);

    expect(playedIds()).toHaveLength(playedBeforeCancel);
  });

  it('plays no sound through the sound manager while muted (Given soundEnabled is false and BootScene walking to x 1000, When update runs for 5 s, Then the sound manager is never asked to start a source)', () => {
    useUiStore.setState({ soundEnabled: false });
    const scene = new BootScene();
    scene.walkTo(1000);

    runFrames(scene, 100);

    expect(createBufferSource).not.toHaveBeenCalled();
  });
});
