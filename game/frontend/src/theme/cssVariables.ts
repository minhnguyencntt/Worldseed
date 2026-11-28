import type { CSSProperties } from 'react';
import { surfaceColors } from './tokens';

// Theme variables set on the App root so every surface (intro, header, story panel, object overlay)
// reads its colours from the theme barrel before it renders. Surfaces that set their own inline
// style (for example the header slot) repeat these so their nearest styled ancestor holds the values.
export const themeVariables = {
  '--theme-surface': surfaceColors.storyPanel.background,
  '--theme-surfaceRaised': surfaceColors.header.background,
  '--theme-text': surfaceColors.storyPanel.text,
  '--theme-textMuted': surfaceColors.storyPanel.textMuted,
  '--theme-accent': surfaceColors.storyPanel.accent,
  '--theme-accentText': surfaceColors.storyPanel.accentText,
  '--theme-object-overlay-surface': surfaceColors.objectOverlay.background,
  '--theme-object-overlay-text': surfaceColors.objectOverlay.text,
  '--theme-object-overlay-text-accent': surfaceColors.objectOverlay.textAccent,
} as CSSProperties;
