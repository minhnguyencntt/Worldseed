import type { SurfaceName } from './tokens';
import { contrastRatio } from './contrast';

export type ThemePair = { id: string; surface: SurfaceName; text: string; background: string };

// Kit surface colours the story text sits on, and the dark ink used on them.
export const KIT_SURFACE = { parchment: '#f0e6be', plaque: '#d9a93a' } as const;
export const KIT_INK = { text: '#2a1d12', muted: '#4a3626' } as const;

export const kitInkPairs: readonly { id: string; text: string; background: string }[] = [
  { id: 'dialogue-text-on-kit-card', text: KIT_INK.text, background: KIT_SURFACE.parchment },
  { id: 'speaker-name-on-card', text: KIT_INK.muted, background: KIT_SURFACE.parchment },
  { id: 'history-on-plaque', text: KIT_INK.text, background: KIT_SURFACE.plaque },
  { id: 'empty-state-on-plaque', text: KIT_INK.muted, background: KIT_SURFACE.plaque },
];

export const themePairs: readonly ThemePair[] = [
  { id: 'intro.text', surface: 'intro', text: 'text', background: 'background' },
  { id: 'intro.textMuted', surface: 'intro', text: 'textMuted', background: 'background' },
  { id: 'intro-body-on-panel', surface: 'intro', text: 'text', background: 'background' },
  { id: 'intro-body', surface: 'intro', text: 'text', background: 'background' },
  { id: 'intro-title', surface: 'intro', text: 'text', background: 'background' },
  { id: 'begin-label', surface: 'storyPanel', text: 'accentText', background: 'accent' },
  { id: 'intro-begin', surface: 'storyPanel', text: 'accentText', background: 'accent' },
  { id: 'intro.body', surface: 'intro', text: 'text', background: 'background' },
  { id: 'intro.title', surface: 'intro', text: 'text', background: 'background' },
  { id: 'intro.begin', surface: 'storyPanel', text: 'accentText', background: 'accent' },
  { id: 'header.text', surface: 'header', text: 'text', background: 'background' },
  { id: 'header.textAccent', surface: 'header', text: 'textAccent', background: 'background' },
  { id: 'storyPanel.text', surface: 'storyPanel', text: 'text', background: 'background' },
  { id: 'storyPanel.textMuted', surface: 'storyPanel', text: 'textMuted', background: 'background' },
  { id: 'storyPanel.accentText', surface: 'storyPanel', text: 'accentText', background: 'accent' },
  { id: 'objectOverlay.text', surface: 'objectOverlay', text: 'text', background: 'background' },
  { id: 'objectOverlay.textAccent', surface: 'objectOverlay', text: 'textAccent', background: 'background' },
  { id: 'dialogue-text-on-card', surface: 'storyPanel', text: 'text', background: 'background' },
  { id: 'speaker-name-on-background', surface: 'storyPanel', text: 'textMuted', background: 'background' },
  { id: 'journal-text-on-background', surface: 'storyPanel', text: 'text', background: 'background' },
];

export function pairsBelowContrast(pairs: readonly ThemePair[], min = 4.5): string[] {
  return pairs.filter((p) => contrastRatio(p.text, p.background) < min).map((p) => p.id);
}
