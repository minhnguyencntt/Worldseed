import type { CharacterSpec } from '../content/schema';
import type { AssetManifest } from '../assets/manifest';

export type CharacterAnimationName = 'idle' | 'walk' | 'interact';

export type Facing = 'left' | 'right';

export type CharacterState = { walking: boolean; interacting: boolean };

// Pure: maps a character state and facing to the animation name the sprite plays.
// Interact wins over walk; walking maps to walk-left or walk-right by facing; otherwise idle.
export function resolveCharacterAnimation(state: CharacterState, facing: Facing): string;
// Pure: picks the asset/animation ref for a character spec entry. Falls back to idle when the
// requested entry is absent, its asset is not in the manifest, or the animation is not defined on it.
export function resolveCharacterAnimation(
  spec: CharacterSpec,
  name: CharacterAnimationName,
  manifest: AssetManifest,
): { asset: string; animation: string };
export function resolveCharacterAnimation(
  first: CharacterState | CharacterSpec,
  second: Facing | CharacterAnimationName,
  manifest?: AssetManifest,
): string | { asset: string; animation: string } {
  if ('animations' in first) {
    const spec = first;
    const name = second as CharacterAnimationName;
    const ref = spec.animations[name];
    if (!ref) return spec.animations.idle;
    const asset = manifest!.assets.find((a) => a.id === ref.asset);
    if (!asset || !asset.animations || !(ref.animation in asset.animations)) return spec.animations.idle;
    return ref;
  }
  if (first.interacting) return 'interact';
  if (first.walking) return second === 'left' ? 'walk-left' : 'walk-right';
  return 'idle';
}

// Pure: turns a walk from fromX to toX into a facing; keeps the previous facing when x is unchanged.
export function resolveFacing(fromX: number, toX: number, previous: Facing = 'right'): Facing {
  if (toX < fromX) return 'left';
  if (toX > fromX) return 'right';
  return previous;
}
