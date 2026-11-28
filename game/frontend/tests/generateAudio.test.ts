import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { type AudioIo, generateAudio } from '../scripts/generateAudio';
import { SOUND_IDS } from '../src/art/audio/soundSet';

const here = dirname(fileURLToPath(import.meta.url));
const ASSETS_ROOT = resolve(here, '../../public/assets');
const AUDIO_DIR = 'worlds/the-boys-room/audio';
const MANIFEST_REL = 'worlds/the-boys-room/manifest.json';
const SAMPLE_RATE = 22050;
const SFX_COUNT = 18;
const WAV_COUNT = SFX_COUNT + 1;

type Manifest = {
  version: number;
  assets: Array<{ id: string; path: string; type: string; [key: string]: unknown }>;
};

/** Fixture seed: the real committed manifest, read as the shape source (not hard-coded). */
const seedManifestText = readFileSync(resolve(ASSETS_ROOT, MANIFEST_REL), 'utf8');

function memIo(): { io: AudioIo; files: Map<string, Uint8Array | string> } {
  const files = new Map<string, Uint8Array | string>();
  const io: AudioIo = {
    readText: (path) => {
      if (path.endsWith('manifest.json')) return seedManifestText;
      throw new Error(`unexpected read: ${path}`);
    },
    writeFile: (path, bytes) => {
      files.set(path, bytes);
    },
  };
  return { io, files };
}

function bytesOf(value: Uint8Array | string | undefined): Uint8Array {
  if (value === undefined) throw new Error('missing file');
  if (typeof value === 'string') return new TextEncoder().encode(value);
  return value;
}

function wavPaths(files: Map<string, Uint8Array | string>): string[] {
  return [...files.keys()].filter((p) => p.endsWith('.wav'));
}

/** Data-chunk sample count from a 44-byte header WAV, in seconds at 22050 Hz mono 16-bit. */
function wavSeconds(bytes: Uint8Array): number {
  const dataBytes = bytes.length - 44;
  return dataBytes / 2 / SAMPLE_RATE;
}

describe('generateAudio', () => {
  describe('determinism and merge', () => {
    it('deterministic: two runs with fresh in-memory writers give byte-identical wav and manifest files', () => {
      const a = memIo();
      const b = memIo();
      generateAudio(a.io, '/root');
      generateAudio(b.io, '/root');

      const pathsA = [...a.files.keys()].sort();
      const pathsB = [...b.files.keys()].sort();
      expect(pathsA).toEqual(pathsB);

      for (const path of pathsA) {
        const x = bytesOf(a.files.get(path));
        const y = bytesOf(b.files.get(path));
        expect(x.length, `length of ${path}`).toBe(y.length);
        expect(Buffer.from(x).equals(Buffer.from(y)), `bytes of ${path}`).toBe(true);
      }

      expect(wavPaths(a.files)).toHaveLength(WAV_COUNT);
      for (const id of SOUND_IDS) {
        expect(a.files.has(`/root/${AUDIO_DIR}/sfx-${id}.wav`), `sfx-${id}.wav written`).toBe(true);
      }
      expect(a.files.has(`/root/${AUDIO_DIR}/tune-bedroom.wav`)).toBe(true);
    });

    it('merges: written manifest has 18 sfx audio ids, audio:tune-bedroom, audio:ambient-room and the non-audio entries', () => {
      const { io, files } = memIo();
      generateAudio(io, '/root');

      const written = JSON.parse(
        new TextDecoder().decode(bytesOf(files.get(`/root/${MANIFEST_REL}`))),
      ) as Manifest;
      const ids = written.assets.map((e) => e.id);

      expect(written.version).toBe(1);
      expect(SOUND_IDS).toHaveLength(SFX_COUNT);
      const sfxIds = ids.filter((id) => id.startsWith('audio:sfx-'));
      expect(sfxIds).toHaveLength(SFX_COUNT);
      for (const id of SOUND_IDS) {
        expect(ids).toContain(`audio:sfx-${id}`);
      }
      expect(ids).toContain('audio:tune-bedroom');
      expect(ids).toContain('audio:ambient-room');
      expect(ids).toContain('room/bed');

      // Non-audio entries survive the merge unchanged.
      const seed = JSON.parse(seedManifestText) as Manifest;
      const seedNonAudio = seed.assets.filter((e) => e.type !== 'audio');
      const writtenNonAudio = written.assets.filter((e) => e.type !== 'audio');
      expect(writtenNonAudio).toEqual(seedNonAudio);
    });
  });

  describe('committed files', () => {
    it('every audio id has a file: each audio manifest entry exists under game/public/assets and the sfx/tune entries are present', () => {
      const manifest = JSON.parse(readFileSync(resolve(ASSETS_ROOT, MANIFEST_REL), 'utf8')) as Manifest;
      const audio = manifest.assets.filter((e) => e.type === 'audio');

      for (const entry of audio) {
        expect(existsSync(resolve(ASSETS_ROOT, entry.path)), `${entry.id} -> ${entry.path}`).toBe(true);
      }

      expect(audio.some((e) => e.id === 'audio:tune-bedroom')).toBe(true);
      expect(audio.filter((e) => e.id.startsWith('audio:sfx-'))).toHaveLength(SFX_COUNT);
    });

    it('wav files short and clean: each sfx is under 0.6 s and the tune is between 20 and 40 s', () => {
      const { io, files } = memIo();
      generateAudio(io, '/root');

      const sfxPaths = wavPaths(files).filter((p) => p.includes('/sfx-'));
      expect(sfxPaths).toHaveLength(SFX_COUNT);
      for (const path of sfxPaths) {
        const seconds = wavSeconds(bytesOf(files.get(path)));
        expect(seconds, `${path} duration`).toBeLessThan(0.6);
      }

      const tune = bytesOf(files.get(`/root/${AUDIO_DIR}/tune-bedroom.wav`));
      const tuneSeconds = wavSeconds(tune);
      expect(tuneSeconds, 'tune-bedroom duration').toBeGreaterThan(20);
      expect(tuneSeconds, 'tune-bedroom duration').toBeLessThan(40);
    });
  });
});
