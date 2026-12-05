// Colour ranges for the protagonist, shared by boy-measure.spec.ts and
// boy-consistency.spec.ts so both use the same thresholds.
// HSV: hue in degrees, saturation and value 0..1.
export type HsvRange = {
  hueMin: number;
  hueMax: number;
  satMin: number;
  valMin: number;
  valMax: number;
};

// Forest-green tunic.
export const TUNIC: HsvRange = { hueMin: 70, hueMax: 160, satMin: 0.25, valMin: 0.2, valMax: 0.85 };
// Brown hair, headband, belt, boots and backpack.
export const BROWN: HsvRange = { hueMin: 10, hueMax: 45, satMin: 0.3, valMin: 0.15, valMax: 0.75 };

// The three images that show the boy, as served by Vite.
export const BOY_IMAGES = [
  { key: 'roomIdleSheet', url: '/src/art/boy/boy-idle.webp' },
  { key: 'startScreenBoy', url: '/src/art/start-boy.png' },
  { key: 'portrait', url: '/src/art/boy-portrait.webp' },
] as const;
