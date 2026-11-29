import { vi } from 'vitest';

// Test-only fake Web Audio backend for runtime/sfx play. Each buffer source that play starts is recorded here,
// so a test can tell an audible step (a started source) from a request that sound-off play drops. Nothing reaches a device.
export const audioStarts: unknown[] = [];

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

// Clears the started-source record and stubs AudioContext for one test; call removeFakeAudio after it.
export function installFakeAudio(): void {
  audioStarts.length = 0;
  vi.stubGlobal('AudioContext', FakeAudioContext);
}

export function removeFakeAudio(): void {
  vi.unstubAllGlobals();
}
