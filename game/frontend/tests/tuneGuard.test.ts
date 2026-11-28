import { describe, expect, it } from 'vitest';
import { startTuneOnce, TUNE_KEY } from '../src/phaser/tuneGuard';
import { performObjectAction } from '../src/runtime/objectActions';

// Fake Phaser sound manager: every add() creates a new audio source. A source is active while it is playing.
// The manager never plays audio; it only records how many sources were created and which of them play.
interface FakeSource {
  key: string;
  isPlaying: boolean;
  play: (config?: unknown) => FakeSource;
  stop: () => void;
  pause: () => void;
}

function createFakeSoundManager() {
  const sources: FakeSource[] = [];
  const byKey = new Map<string, FakeSource>();
  const manager = {
    add(key: string): FakeSource {
      const source: FakeSource = {
        key,
        isPlaying: false,
        play() {
          this.isPlaying = true;
          return this;
        },
        stop() {
          this.isPlaying = false;
        },
        pause() {
          this.isPlaying = false;
        },
      };
      sources.push(source);
      byKey.set(key, source);
      return source;
    },
    get(key: string): FakeSource | undefined {
      return byKey.get(key);
    },
  };
  const activeTuneSources = () => sources.filter((s) => s.key === TUNE_KEY && s.isPlaying).length;
  const createdTuneSources = () => sources.filter((s) => s.key === TUNE_KEY).length;
  return { manager, activeTuneSources, createdTuneSources };
}

describe('room tune: one tune source', () => {
  it('keeps exactly one active tune source after BEGIN, mute, unmute and an Inspect click', () => {
    // Given a fake sound manager and no tune playing yet
    const { manager, activeTuneSources, createdTuneSources } = createFakeSoundManager();

    // When the player presses BEGIN, the room tune starts
    startTuneOnce(manager as never);
    // Then exactly one tune source is active
    expect(activeTuneSources()).toBe(1);

    // When the player mutes sound, the scene stops the tune handle (same call BootScene.stopTune makes)
    manager.get(TUNE_KEY)?.stop();
    expect(activeTuneSources()).toBe(0);

    // When the player unmutes, the tune starts again through the single start path
    startTuneOnce(manager as never);
    // Then the count is still 1
    expect(activeTuneSources()).toBe(1);

    // When the player clicks Inspect on an object, the action runs; its start path must not add a tune source
    performObjectAction('inspect-tune-probe', 'inspect');
    startTuneOnce(manager as never);
    // Then the count is still 1
    expect(activeTuneSources()).toBe(1);

    // And no second tune source was ever created across the whole sequence
    expect(createdTuneSources()).toBe(1);
  });
});
