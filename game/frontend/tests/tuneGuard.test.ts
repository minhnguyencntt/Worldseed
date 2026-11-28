import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setTuneEnabled, startTuneOnce, TUNE_KEY } from '../src/phaser/tuneGuard';
import { performObjectAction } from '../src/runtime/objectActions';
import { useUiStore } from '../src/store/uiStore';

// Fake Phaser sound manager: every add() creates a new audio source. A source is active while it is playing.
// The manager never plays audio; it only records how many sources were created and which of them play.
interface FakeSource {
  key: string;
  isPlaying: boolean;
  isPaused: boolean;
  play: (config?: unknown) => FakeSource;
  stop: () => void;
  pause: () => void;
  resume: () => void;
}

function createFakeSoundManager() {
  const sources: FakeSource[] = [];
  const byKey = new Map<string, FakeSource>();
  const manager = {
    add(key: string): FakeSource {
      const source: FakeSource = {
        key,
        isPlaying: false,
        isPaused: false,
        play() {
          this.isPlaying = true;
          this.isPaused = false;
          return this;
        },
        stop() {
          this.isPlaying = false;
          this.isPaused = false;
        },
        pause() {
          this.isPlaying = false;
          this.isPaused = true;
        },
        resume() {
          this.isPlaying = true;
          this.isPaused = false;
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

    // When the player mutes sound, the scene pauses the guard's tune (same call BootScene.setTune makes)
    setTuneEnabled(manager as never, false);
    expect(activeTuneSources()).toBe(0);

    // When the player unmutes, the same tune resumes through the guard
    setTuneEnabled(manager as never, true);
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

// Recording fake Phaser sound: add, play, stop, pause and resume are spies so each test can read the calls made.
interface RecordingSound {
  key: string;
  isPlaying: boolean;
  isPaused: boolean;
  play: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
}

function makeRecordingSound(key: string): RecordingSound {
  const sound: RecordingSound = {
    key,
    isPlaying: false,
    isPaused: false,
    play: vi.fn(),
    stop: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
  };
  sound.play.mockImplementation(() => {
    sound.isPlaying = true;
    sound.isPaused = false;
    return sound;
  });
  sound.stop.mockImplementation(() => {
    sound.isPlaying = false;
    sound.isPaused = false;
    return sound;
  });
  sound.pause.mockImplementation(() => {
    sound.isPlaying = false;
    sound.isPaused = true;
    return sound;
  });
  sound.resume.mockImplementation(() => {
    sound.isPlaying = true;
    sound.isPaused = false;
    return sound;
  });
  return sound;
}

// Recording fake sound manager: add creates a recorded sound, get returns the first sound with the key.
function createRecordingSoundManager() {
  const sounds: RecordingSound[] = [];
  const manager = {
    add: vi.fn((key: string, _config?: unknown) => {
      const sound = makeRecordingSound(key);
      sounds.push(sound);
      return sound;
    }),
    get: vi.fn((key: string) => sounds.find((s) => s.key === key)),
  };
  return { manager, sounds };
}

describe('startTuneOnce with a recording sound manager', () => {
  beforeEach(() => {
    useUiStore.setState({ soundEnabled: true });
  });

  it('adds the tune-bedroom instance once with loop true when startTuneOnce is called twice with sound on', () => {
    // Given sound is enabled and the sound manager holds no tune yet
    const { manager, sounds } = createRecordingSoundManager();

    // When startTuneOnce is called twice
    startTuneOnce(manager as never);
    startTuneOnce(manager as never);

    // Then add was called once with the tune key and loop true
    expect(manager.add).toHaveBeenCalledTimes(1);
    expect(manager.add).toHaveBeenCalledWith(TUNE_KEY, expect.objectContaining({ loop: true }));
    // And exactly one tune-bedroom instance exists and it is playing once
    expect(sounds.filter((s) => s.key === TUNE_KEY)).toHaveLength(1);
    expect(sounds[0].play).toHaveBeenCalledTimes(1);
  });

  it('pauses the same tune instance when muted and resumes that same instance when unmuted, adding no new sound', () => {
    // Given the tune is started with sound on
    const { manager, sounds } = createRecordingSoundManager();
    const tune = startTuneOnce(manager as never);
    expect(sounds[0].isPlaying).toBe(true);

    // When sound is muted and setTuneEnabled(false) runs, Then the instance is paused and no longer playing
    useUiStore.setState({ soundEnabled: false });
    setTuneEnabled(manager as never, false);
    expect(sounds[0].pause).toHaveBeenCalledTimes(1);
    expect(sounds[0].isPlaying).toBe(false);

    // When sound is unmuted and setTuneEnabled(true) runs, Then the same instance object is resumed
    useUiStore.setState({ soundEnabled: true });
    setTuneEnabled(manager as never, true);
    expect(sounds[0].resume).toHaveBeenCalledTimes(1);
    expect(sounds[0].isPlaying).toBe(true);
    expect(manager.get(TUNE_KEY)).toBe(tune);

    // And add was still called once, with no second sound created
    expect(manager.add).toHaveBeenCalledTimes(1);
    expect(sounds).toHaveLength(1);
  });

  it('mute then unmute resumes same instance', () => {
    // Scenario: Given the tune started with sound on,
    // When sound is muted and then unmuted with setTuneEnabled,
    // Then add ran once, pause ran once, resume ran once, play ran once, and the stored object is identical.
    const { manager, sounds } = createRecordingSoundManager();
    const first = startTuneOnce(manager as never);

    useUiStore.setState({ soundEnabled: false });
    setTuneEnabled(manager as never, false);
    useUiStore.setState({ soundEnabled: true });
    setTuneEnabled(manager as never, true);
    const second = startTuneOnce(manager as never);

    expect(second).toBe(first);
    expect(sounds[0]).toBe(first);
    expect(manager.add).toHaveBeenCalledTimes(1);
    expect(sounds[0].pause).toHaveBeenCalledTimes(1);
    expect(sounds[0].resume).toHaveBeenCalledTimes(1);
    expect(sounds[0].play).toHaveBeenCalledTimes(1);
  });

  it('muted BEGIN creates nothing, unmute adds one looping', () => {
    // Scenario: Given sound is off at BEGIN, When startTuneOnce runs, Then no sound is added;
    // When sound is turned on and setTuneEnabled(true) runs, Then exactly one looping TUNE_KEY sound is added and played once.
    const { manager, sounds } = createRecordingSoundManager();
    useUiStore.setState({ soundEnabled: false });

    startTuneOnce(manager as never);
    expect(manager.add).toHaveBeenCalledTimes(0);
    expect(sounds).toHaveLength(0);

    useUiStore.setState({ soundEnabled: true });
    setTuneEnabled(manager as never, true);
    expect(manager.add).toHaveBeenCalledTimes(1);
    expect(manager.add).toHaveBeenCalledWith(TUNE_KEY, expect.objectContaining({ loop: true }));
    expect(sounds[0].play).toHaveBeenCalledTimes(1);
  });
});

describe('startTuneOnce survives a failing manager lookup', () => {
  beforeEach(() => {
    useUiStore.setState({ soundEnabled: true });
  });

  it('does not throw when the manager get throws, and adds one looping TUNE_KEY sound at TUNE_VOLUME on two calls', async () => {
    // Given a fresh tune module (no handle from earlier tests)
    vi.resetModules();
    const fresh = await import('../src/phaser/tuneGuard');

    // And a sound manager whose get throws a TypeError and whose add returns a fake sound
    const fakeSound = {
      isPlaying: false,
      play: vi.fn(() => {
        fakeSound.isPlaying = true;
        return fakeSound;
      }),
      stop: vi.fn(),
      pause: vi.fn(),
    };
    const manager = {
      get: vi.fn(() => {
        throw new TypeError("Cannot read properties of null (reading 'length')");
      }),
      add: vi.fn((_key: string, _config?: unknown) => fakeSound),
    };

    // When startTuneOnce is called twice after BEGIN
    expect(() => fresh.startTuneOnce(manager as never)).not.toThrow();
    expect(() => fresh.startTuneOnce(manager as never)).not.toThrow();

    // Then add ran once with the tune key, loop true and TUNE_VOLUME
    expect(manager.add).toHaveBeenCalledTimes(1);
    expect(manager.add).toHaveBeenCalledWith(fresh.TUNE_KEY, { loop: true, volume: fresh.TUNE_VOLUME });
  });
});

describe('startTuneOnce across two scenes sharing one sound manager', () => {
  beforeEach(() => {
    useUiStore.setState({ soundEnabled: true });
  });

  it('second scene start adds no new tune-bedroom', () => {
    // Given two fake scenes that share one fake sound manager with add, play and getAll counters
    const sounds: RecordingSound[] = [];
    const manager = {
      add: vi.fn((key: string, _config?: unknown) => {
        const sound = makeRecordingSound(key);
        sounds.push(sound);
        return sound;
      }),
      getAll: vi.fn((key: string) => sounds.filter((s) => s.key === key)),
    };
    const sceneA = { sound: manager };
    const sceneB = { sound: manager };

    // When startTuneOnce runs on the first scene and then on the second scene
    startTuneOnce(sceneA.sound as never);
    startTuneOnce(sceneB.sound as never);

    // Then add was called once for TUNE_KEY and that one sound is played once
    expect(manager.add).toHaveBeenCalledTimes(1);
    expect(manager.add).toHaveBeenCalledWith(TUNE_KEY, expect.objectContaining({ loop: true }));
    expect(sounds.filter((s) => s.key === TUNE_KEY)).toHaveLength(1);
    expect(sounds[0].play).toHaveBeenCalledTimes(1);
    expect(sounds[0].isPlaying).toBe(true);
  });
});
