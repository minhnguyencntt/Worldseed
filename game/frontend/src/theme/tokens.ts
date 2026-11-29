export const palette = {
  ink0: '#14101c',
  ink1: '#241b33',
  ink2: '#3a2a4d',
  wood0: '#4a3020',
  wood1: '#6b4a2f',
  wood2: '#8f6a43',
  wood3: '#b88a55',
  sand: '#e0b878',
  cream: '#f4e8c8',
  white: '#fff8e8',
  wall0: '#2c4a5e',
  wall1: '#3f6d86',
  wall2: '#6aa0b4',
  green0: '#2f5a3a',
  green1: '#5f9a4a',
  red: '#b8453a',
  gold: '#f0c040',
  lamp: '#ffd98a',
} as const;

export const surfaceColors = {
  intro: {
    text: palette.cream,
    textMuted: palette.sand,
    background: palette.ink0,
  },
  header: {
    text: palette.cream,
    textAccent: palette.gold,
    background: palette.ink1,
  },
  storyPanel: {
    text: palette.cream,
    textMuted: palette.sand,
    background: palette.ink2,
    accent: palette.gold,
    accentText: palette.ink0,
  },
  objectOverlay: {
    text: palette.cream,
    textAccent: palette.gold,
    background: palette.wood0,
  },
} as const;

/** Mobile body text role: dialogue, choices, log and labels at 375x812. */
export const bodyText = {
  fontSize: 16,
  lineHeight: 1.5,
  /** Speaker name on the story-panel background (≥ 4.5:1). */
  speaker: {
    color: surfaceColors.storyPanel.textMuted,
    background: surfaceColors.storyPanel.background,
  },
  /** Boy / object label on the overlay plaque (≥ 4.5:1). */
  boyLabel: {
    color: surfaceColors.objectOverlay.textAccent,
    background: surfaceColors.objectOverlay.background,
  },
} as const;

export type SurfaceName = keyof typeof surfaceColors;
