import { describe, it, expect, vi } from 'vitest';
import { createStepper } from '../src/phaser/stepSounds';

// Unit test for UNIT-833 (REQ-407): footstep sounds alternate a, b, a, b, reset after stop, and stay silent while muted.
// The play function is a mock at the sound boundary; the stepper under test is the real product code.
describe('stepper alternation', () => {
  it('alternates step-a and step-b across four steps (Given a stepper that is enabled, When step() is called four times, Then it plays step-a, step-b, step-a, step-b)', () => {
    const play = vi.fn();
    const stepper = createStepper(play, () => true);

    stepper.step();
    stepper.step();
    stepper.step();
    stepper.step();

    expect(play.mock.calls.map((call) => call[0])).toEqual(['step-a', 'step-b', 'step-a', 'step-b']);
  });

  it('starts again at step-a after stop() (Given two steps were played, When stop() is called and step() is called, Then the next sound is step-a)', () => {
    const play = vi.fn();
    const stepper = createStepper(play, () => true);

    stepper.step();
    stepper.step();
    stepper.stop();
    stepper.step();

    expect(play.mock.calls.map((call) => call[0])).toEqual(['step-a', 'step-b', 'step-a']);
  });

  it('plays nothing while muted (Given isEnabled returns false, When step() is called, Then play is never called)', () => {
    const play = vi.fn();
    const stepper = createStepper(play, () => false);

    stepper.step();
    stepper.step();
    stepper.step();

    expect(play).not.toHaveBeenCalled();
  });
});
