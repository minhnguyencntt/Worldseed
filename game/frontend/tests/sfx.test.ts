import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSnapshot } from '../src/runtime/sessionSnapshot';
import { scene, world } from '../src/runtime/content';
import { createInitialState } from '@game/state/gameState';

// The tune guard is the only path to the room tune; it is replaced by a spy so no Phaser sound is touched.
vi.mock('../src/phaser/tuneGuard', () => ({ setTuneEnabled: vi.fn() }));

// Fake Web Audio backend: records every buffer source started. Nothing is ever rendered to a device.
const audioStarts: unknown[] = [];

class FakeAudioContext {
  destination = {};
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  createBufferSource() {
    const source = {
      buffer: null as unknown,
      connect: vi.fn(),
      start: vi.fn(() => {
        audioStarts.push(source);
      }),
    };
    return source;
  }
}

beforeEach(() => {
  audioStarts.length = 0;
  localStorage.clear();
  vi.stubGlobal('AudioContext', FakeAudioContext);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('sfx play respects soundEnabled', () => {
  describe('mute gate', () => {
    it('plays nothing while muted and one sound once unmuted: Given soundEnabled is false, when a click is played, then no audio source starts; when soundEnabled is true, then exactly one starts', async () => {
      const { play } = await import('../src/runtime/sfx');
      const { useUiStore } = await import('../src/store/uiStore');

      // Given sound is muted in useUiStore
      useUiStore.setState({ soundEnabled: false });

      // When a click effect is played while muted
      play('click');
      // Then no audio source is started
      expect(audioStarts).toHaveLength(0);

      // When sound is turned back on and the same effect is played again
      useUiStore.setState({ soundEnabled: true });
      play('click');
      // Then exactly one audio source is started
      expect(audioStarts).toHaveLength(1);
    });

    it('drives the tune guard on toggle: Given sound is on, when it is toggled off then on, then setTuneEnabled is called with false then true', async () => {
      const { useUiStore } = await import('../src/store/uiStore');
      const { setTuneEnabled } = await import('../src/phaser/tuneGuard');
      const tuneSpy = vi.mocked(setTuneEnabled);

      // Given sound is on
      useUiStore.setState({ soundEnabled: true });
      tuneSpy.mockClear();

      // When the player toggles sound off and then on
      useUiStore.getState().toggleSound();
      useUiStore.getState().toggleSound();

      // Then the tune guard receives false, then true
      expect(tuneSpy.mock.calls.map((c) => c[0])).toEqual([false, true]);
    });
  });

  describe('reload with sound off', () => {
    it('hydrates muted and plays nothing: Given a saved v2 session with soundEnabled false, when the app reloads, then soundEnabled is false, no tune starts and play makes no audio call', async () => {
      // Given a saved v2 session with sound off in the browser storage
      const snapshot = buildSnapshot({
        started: false,
        boy: null,
        storyLog: [],
        story: { speaker: '', line: '', choices: [] },
        openTab: 'inventory',
        panelCollapsed: false,
        soundEnabled: false,
        state: createInitialState(world, scene),
      });
      localStorage.setItem('worldseed:session:v2', JSON.stringify(snapshot));

      // When the store module is loaded again (a fresh page load)
      vi.resetModules();
      const { useUiStore } = await import('../src/store/uiStore');
      const { play } = await import('../src/runtime/sfx');
      const { setTuneEnabled } = await import('../src/phaser/tuneGuard');

      // Then sound is hydrated as off and the tune guard is told to stay silent
      expect(useUiStore.getState().soundEnabled).toBe(false);
      expect(vi.mocked(setTuneEnabled)).toHaveBeenLastCalledWith(false);

      // When a click effect is played after reload
      play('click');

      // Then no audio source is started
      expect(audioStarts).toHaveLength(0);
    });
  });
});

describe('muted_plays_nothing', () => {
  it('plays no action sound while muted: Given soundEnabled is false, when inspect, push, search and leave are played, then no audio source starts for any of them', async () => {
    const { play } = await import('../src/runtime/sfx');
    const { useUiStore } = await import('../src/store/uiStore');

    // Given sound is muted in useUiStore
    useUiStore.setState({ soundEnabled: false });

    // When each action sound is played while muted
    play('inspect');
    play('push');
    play('search');
    play('leave');

    // Then no audio source is started for any of them
    expect(audioStarts).toHaveLength(0);
  });

  it('does not play while soundEnabled is false: Given soundEnabled is false, when play and every object action run, then no audio source starts; when soundEnabled is true, then one starts', async () => {
    const { play } = await import('../src/runtime/sfx');
    const { performObjectAction } = await import('../src/runtime/objectActions');
    const { useUiStore } = await import('../src/store/uiStore');
    const { useGameStore } = await import('../src/store/gameStore');
    const { createInitialState: createState } = await import('@game/state/gameState');
    const { scene: liveScene, world: liveWorld } = await import('../src/runtime/content');

    // Given a started game state and sound muted in useUiStore
    useGameStore.setState({ state: createState(liveWorld, liveScene) });
    useUiStore.setState({ soundEnabled: false });

    // When play is called and every object action runs while muted
    play('inspect');
    for (const object of liveScene.objects) {
      for (const action of object.actions) performObjectAction(object.id, action.id);
    }

    // Then no audio source is started
    expect(audioStarts).toHaveLength(0);

    // When sound is turned back on and one sound is played
    useUiStore.setState({ soundEnabled: true });
    play('inspect');

    // Then exactly one audio source is started
    expect(audioStarts).toHaveLength(1);
  });
});
