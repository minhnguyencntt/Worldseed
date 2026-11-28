import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOUND_IDS, renderSound } from '../src/art/audio/soundSet';
import { SAMPLE_RATE } from '../src/art/audio/synth';
import { renderTune } from '../src/art/audio/tune';
import { encodeWav } from '../src/lib/wavEncode';

export interface AudioIo {
  readText(path: string): string;
  writeFile(path: string, bytes: Uint8Array | string): void;
}

type ManifestEntry = {
  id: string;
  path: string;
  type: string;
  [key: string]: unknown;
};

type Manifest = {
  version: number;
  assets: ManifestEntry[];
};

const AUDIO_REL = 'worlds/the-boys-room/audio';
const MANIFEST_REL = 'worlds/the-boys-room/manifest.json';

/** Render every SFX and the tune to WAV under assetsRoot and merge audio entries into the manifest. */
export function generateAudio(io: AudioIo, assetsRoot = '../../public/assets'): void {
  const entries: ManifestEntry[] = [];

  for (const id of SOUND_IDS) {
    const file = `sfx-${id}.wav`;
    const bytes = encodeWav(renderSound(id), SAMPLE_RATE);
    io.writeFile(`${assetsRoot}/${AUDIO_REL}/${file}`, bytes);
    entries.push({
      id: `audio:sfx-${id}`,
      path: `${AUDIO_REL}/${file}`,
      type: 'audio',
    });
  }

  {
    const file = 'tune-bedroom.wav';
    const bytes = encodeWav(renderTune(), SAMPLE_RATE);
    io.writeFile(`${assetsRoot}/${AUDIO_REL}/${file}`, bytes);
    entries.push({
      id: 'audio:tune-bedroom',
      path: `${AUDIO_REL}/${file}`,
      type: 'audio',
    });
  }

  const manifestPath = `${assetsRoot}/${MANIFEST_REL}`;
  const m = JSON.parse(io.readText(manifestPath)) as Manifest;
  m.assets = m.assets.filter(
    (e) => !e.id.startsWith('audio:sfx-') && e.id !== 'audio:tune-bedroom',
  );
  m.assets.push(...entries);
  io.writeFile(manifestPath, `${JSON.stringify(m, null, 2)}\n`);
}

// Entry point: only runs as a CLI (npm run audio:generate), not when imported by tests.
if (process.env.VITEST === undefined) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../public/assets');
  generateAudio(
    {
      readText: (path) => readFileSync(path, 'utf8'),
      writeFile: (path, bytes) => {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, bytes);
      },
    },
    root,
  );
}
