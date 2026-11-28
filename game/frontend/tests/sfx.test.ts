import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { play } from '../src/runtime/sfx';
import { useUiStore } from '../src/store/uiStore';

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

describe('sfx play respects soundEnabled', () => {
  beforeEach(() => {
    audioStarts.length = 0;
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('makes no audio call while soundEnabled is false and plays one call once it is true', () => {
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
});
