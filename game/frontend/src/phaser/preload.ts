import type Phaser from 'phaser';
import type { SceneDef } from '@game/state/types';
import type { AssetEntry, AssetManifest } from '@game/assets/manifest';
import { planPreload } from '@game/engine/planPreload';

export const FALLBACK_KEY = 'fallback:missing';

export type Preloader = {
  resolveKey(id: string): string;
  dispose(): void;
};

// Generates the fallback texture, queues the planned assets and tracks failed loads.
// dispose() removes the loaderror listener, the queued textures and the fallback texture, and clears failed ids.
export function createPreloader(scene: Phaser.Scene, content: SceneDef, manifest: AssetManifest): Preloader {
  const failed = new Set<string>();
  const queued: string[] = [];

  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xff00ff).fillRect(0, 0, 8, 8).fillStyle(0x000000).fillRect(0, 0, 4, 4).fillRect(4, 4, 4, 4);
  g.generateTexture(FALLBACK_KEY, 8, 8);
  g.destroy();

  const onLoadError = (file: { key: string }) => failed.add(file.key);
  scene.load.on('loaderror', onLoadError);

  const plan = planPreload(content, manifest);
  plan.unknown.forEach((id) => console.warn(`unknown asset ref: ${id}`));
  for (const id of plan.load) {
    const entry = manifest.assets.find((a: AssetEntry) => a.id === id);
    if (entry && entry.type === 'image') {
      scene.load.image(entry.id, `assets/${entry.path}`);
      queued.push(entry.id);
    } else if (entry && entry.type === 'spritesheet' && entry.frames) {
      scene.load.spritesheet(entry.id, `assets/${entry.path}`, {
        frameWidth: entry.frames.frameWidth,
        frameHeight: entry.frames.frameHeight,
      });
      queued.push(entry.id);
    }
  }

  // Effect textures (light overlays + dust) are not always scene refs; load every effects/ entry by manifest id.
  const EFFECT_PREFIX = 'worlds/the-boys-room/effects/';
  const queuedSet = new Set(queued);
  for (const entry of manifest.assets.filter((a: AssetEntry) => a.path.startsWith(EFFECT_PREFIX))) {
    if (queuedSet.has(entry.id)) continue;
    scene.load.image(entry.id, `assets/${entry.path}`);
    queued.push(entry.id);
    queuedSet.add(entry.id);
  }

  // Audio (sfx + tune) is never a scene ref, so planPreload does not list it; load every audio entry by manifest id.
  // Audio ids stay out of `queued`: dispose() only removes textures.
  if (typeof scene.load.audio === 'function') {
    for (const entry of manifest.assets.filter((a: AssetEntry) => a.type === 'audio')) {
      scene.load.audio(entry.id, `assets/${entry.path}`);
    }
  }

  return {
    // Maps an asset id to a loaded texture key, or the fallback for unknown or failed ids.
    // Missing effect (and other) ids resolve to FALLBACK_KEY — never throw.
    resolveKey(id: string): string {
      if (failed.has(id)) return FALLBACK_KEY;
      const entry = manifest.assets.find((a: AssetEntry) => a.id === id);
      return entry ? entry.id : FALLBACK_KEY;
    },
    dispose(): void {
      scene.load.off('loaderror', onLoadError);
      for (let i = 0; i < queued.length; i++) {
        if (scene.textures.exists(queued[i])) scene.textures.remove(queued[i]);
      }
      queued.length = 0;
      if (scene.textures.exists(FALLBACK_KEY)) scene.textures.remove(FALLBACK_KEY);
      failed.clear();
    },
  };
}
