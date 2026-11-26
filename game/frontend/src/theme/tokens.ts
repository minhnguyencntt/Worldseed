export const surfaceColors = {
  intro: { text: '#F5F1E6', textMuted: '#B8B2A0', background: '#1B1B2F' },
  header: { text: '#F5F1E6', textAccent: '#FFD166', background: '#22223A' },
  storyPanel: {
    text: '#F5F1E6',
    textMuted: '#B8B2A0',
    background: '#2A2440',
    accent: '#FFD166',
    accentText: '#1B1B2F',
  },
  objectOverlay: { text: '#F5F1E6', textAccent: '#FFD166', background: '#101820' },
} as const;

export type SurfaceName = keyof typeof surfaceColors;
