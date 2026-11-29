import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { createStepper, STEP_INTERVAL_S } from '../src/phaser/stepSounds';
import { play } from '../src/runtime/sfx';
import { useUiStore } from '../src/store/uiStore';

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
