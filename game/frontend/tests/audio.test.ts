import { createElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StartOverDialog } from '../src/components/StartOverDialog';
import { createTypewriterTick } from '../src/components/storySounds';
import { renderSound } from '../src/art/audio/soundSet';
import { chooseOption } from '../src/runtime/chooseOption';
import { play } from '../src/runtime/sfx';
import { createAutosaver, setActiveAutosaver, type Autosaver } from '../src/runtime/sessionAutosave';
import { buildSnapshot, SESSION_KEY } from '../src/runtime/sessionSnapshot';
import { useGameStore } from '../src/store/gameStore';
import { useSessionStore } from '../src/store/sessionStore';
import { useUiStore } from '../src/store/uiStore';

// Unit test for UNIT-802 (REQ-392): story sounds (typewriter throttle, choice, start over) and global mute.
// Real code runs: createTypewriterTick, chooseOption, StartOverDialog, the sfx play entry point, the session
// autosaver and the uiStore. The external dependencies are the Web Audio context (AudioContext, faked below),
// the sound renderer (wrapped only to record which sound id is played) and the scene content (replaced with one
// dialogue node so chooseOption has a choice to pick).

// Records every sound id the real sfx play actually renders (renderSound runs only when a sound plays).
vi.mock('../src/art/audio/soundSet', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/art/audio/soundSet')>();
  return { ...actual, renderSound: vi.fn(actual.renderSound) };
});

// The scene is replaced with one DialogueNode so the store's activeDialogue pointer selects it.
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

// Fake Web Audio context: the external audio output. Every started buffer source is recorded.
const startedSources: { start: ReturnType<typeof vi.fn> }[] = [];

class FakeAudioContext {
  destination = {};
  createBuffer(_channels: number, length: number) {
    return { getChannelData: () => new Float32Array(length) };
  }
  createBufferSource() {
    const source = { buffer: null as unknown, connect: vi.fn(), start: vi.fn() };
    startedSources.push(source);
    return source;
  }
}

const renderMock = vi.mocked(renderSound);

// The sound ids the real play entry point rendered, in order.
function playedIds(): string[] {
  return renderMock.mock.calls.map(([id]) => id as string);
}

let autosaver: Autosaver | null = null;

beforeEach(() => {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  renderMock.mockClear();
  startedSources.length = 0;
  useUiStore.setState({ soundEnabled: true });
  // Wire the autosaver the same way the app entry does, so toggling sound writes the saved session.
  autosaver = createAutosaver({
    collect: () => {
      const session = useSessionStore.getState();
      const state = useGameStore.getState().state;
      if (state === null) throw new Error('No game state to save');
      return buildSnapshot({
        started: session.started,
        boy: session.boy,
        storyLog: session.storyLog,
        story: session.story,
        openTab: session.openTab,
        panelCollapsed: session.panelCollapsed,
        soundEnabled: useUiStore.getState().soundEnabled,
        state,
      });
    },
  });
  setActiveAutosaver(autosaver);
  // Given the dialogue node 'n1' is the active node in the game store
  useGameStore.getState().hydrate();
  useGameStore.getState().setState((prev) => ({ ...prev, activeDialogue: 'n1' }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setActiveAutosaver(null);
  autosaver?.dispose();
  autosaver = null;
  vi.unstubAllGlobals();
});

describe('story sounds and mute', () => {
  it('caps the typewriter at 13 plays when 30 requests arrive within one second', () => {
    // Given fake timers and sound on
    vi.useFakeTimers();
    const start = Date.now();
    const tick = createTypewriterTick(play, () => Date.now(), useUiStore.getState().soundEnabled);

    // When 30 typewriter requests arrive evenly across 1 s
    for (let i = 0; i < 30; i += 1) {
      vi.setSystemTime(start + Math.floor((i * 1000) / 30));
      tick();
    }

    // Then the typewriter plays at most 13 times and at least once
    const typewriterPlays = playedIds().filter((id) => id === 'typewriter');
    expect(typewriterPlays.length).toBeGreaterThanOrEqual(1);
    expect(typewriterPlays.length).toBeLessThanOrEqual(13);
    expect(playedIds().every((id) => id === 'typewriter')).toBe(true);
  });

  it('plays sfx-choice exactly once when a dialogue choice is picked', () => {
    // When the player picks the first choice
    chooseOption(0);

    // Then the choice sound plays exactly once
    expect(playedIds()).toEqual(['choice']);
  });

  it('plays sfx-start-over exactly once when Start over is confirmed', () => {
    // Given the Start over dialog is open with sound on
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(createElement(StartOverDialog, { open: true, onCancel, onConfirm }));

    // When the player confirms Start over
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

    // Then the start-over sound plays exactly once and the reset is requested once
    expect(playedIds()).toEqual(['start-over']);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('plays nothing while muted and saves soundEnabled false in worldseed:session:v2', () => {
    // Given the player mutes sound through the real toggle
    useUiStore.getState().toggleSound();
    expect(useUiStore.getState().soundEnabled).toBe(false);

    // When the typewriter, a choice and a Start over confirm all happen
    vi.useFakeTimers();
    const start = Date.now();
    const tick = createTypewriterTick(play, () => Date.now(), useUiStore.getState().soundEnabled);
    for (let i = 0; i < 30; i += 1) {
      vi.setSystemTime(start + Math.floor((i * 1000) / 30));
      tick();
    }
    chooseOption(0);
    render(createElement(StartOverDialog, { open: true, onCancel: vi.fn(), onConfirm: vi.fn() }));
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

    // Then no sound plays at all
    expect(renderMock).not.toHaveBeenCalled();
    expect(startedSources).toHaveLength(0);

    // And the saved session holds soundEnabled false
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as { soundEnabled?: unknown } | null;
    expect(saved).not.toBeNull();
    expect(saved?.soundEnabled).toBe(false);
  });
});
