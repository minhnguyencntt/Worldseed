// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StartOverDialog } from '../src/components/StartOverDialog';
import { StoryPanel } from '../src/components/StoryPanel';
import { play as sfxPlay } from '../src/runtime/sfx';
import { startOver } from '../src/runtime/startOver';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { useUiStore } from '../src/store/uiStore';

// Web Audio sits behind the sfx play entry point, an external dependency: it is mocked here.
vi.mock('../src/runtime/sfx', () => ({ play: vi.fn() }));

// The scene is replaced with one DialogueNode so the active dialogue node drives the story panel.
vi.mock('../src/runtime/content', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/runtime/content')>();
  return {
    ...actual,
    scene: {
      ...actual.scene,
      dialogue: [
        {
          id: 'n1',
          speaker: 'Mum',
          text: 'What will you do?',
          choices: [{ text: 'Open the box' }, { text: 'Ignore it' }],
        },
      ],
    },
  };
});

// The reveal text is 17 characters, so the reveal interval fires 17 times within the first 680 ms.
const REVEAL_STEP_MS = 10;

// The app's sound gate reads performance.now(), so the test owns that clock and moves it with the fake timers.
// Each test starts from a base clock later than the previous one, so the gate's last-tick time never leaks between tests.
let clockBase = 1_000_000;
let fakeNow = 0;

function advanceFakeTime(ms: number): void {
  for (let elapsed = 0; elapsed < ms; elapsed += REVEAL_STEP_MS) {
    fakeNow += REVEAL_STEP_MS;
    act(() => {
      vi.advanceTimersByTime(REVEAL_STEP_MS);
    });
  }
}

function callsFor(id: string): unknown[][] {
  return vi.mocked(sfxPlay).mock.calls.filter(([soundId]) => soundId === id);
}

beforeEach(() => {
  vi.mocked(sfxPlay).mockClear();
  fakeNow = clockBase;
  clockBase += 100_000;
  vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
  vi.useFakeTimers();
  useUiStore.setState({ soundEnabled: true });
  useSessionStore.getState().reset();
  useGameStore.getState().hydrate();
  useGameStore.getState().setState((prev) => ({ ...prev, activeDialogue: 'n1' }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('story reveal typewriter tick', () => {
  it('plays between 1 and 12 typewriter sounds in 1000 ms of fake time while the story text reveals', () => {
    // Given the story panel shows the active dialogue line with sound on
    render(<StoryPanel />);

    // When 1000 ms of fake time pass
    advanceFakeTime(1000);

    // Then the typewriter sound plays at least once and at most 12 times
    const typewriterCalls = callsFor('typewriter');
    expect(typewriterCalls.length).toBeGreaterThanOrEqual(1);
    expect(typewriterCalls.length).toBeLessThanOrEqual(12);
  });
});

describe('dialogue choice click sound', () => {
  it('plays the choice sound exactly once when a choice is clicked', () => {
    // Given the story panel shows the active dialogue with two choices
    render(<StoryPanel />);

    // When the first choice is clicked
    fireEvent.click(screen.getByRole('button', { name: 'Open the box' }));

    // Then the choice sound plays exactly once
    expect(callsFor('choice')).toHaveLength(1);
  });
});

describe('Start over confirm sound', () => {
  it('plays the start-over sound exactly once when Start over is confirmed', () => {
    // Given the Start over confirmation dialog is open
    render(<StartOverDialog open onCancel={() => {}} onConfirm={startOver} />);

    // When the player confirms Start over
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

    // Then the start-over sound plays exactly once
    expect(callsFor('start-over')).toHaveLength(1);
  });
});

describe('muted story sounds', () => {
  it('plays nothing for the typewriter, choice or Start over while sound is muted', () => {
    // Given sound is muted and the story panel is shown
    useUiStore.setState({ soundEnabled: false });
    render(<StoryPanel />);

    // When the reveal runs for 1000 ms and a choice is clicked
    advanceFakeTime(1000);
    fireEvent.click(screen.getByRole('button', { name: 'Open the box' }));

    // And Start over is confirmed in the dialog
    render(<StartOverDialog open onCancel={() => {}} onConfirm={startOver} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

    // Then no sound plays at all
    expect(sfxPlay).not.toHaveBeenCalled();
  });
});
