import type { SurfaceName } from './tokens';
import { contrastRatio } from './contrast';

export type ThemePair = { id: string; surface: SurfaceName; text: string; background: string };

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
