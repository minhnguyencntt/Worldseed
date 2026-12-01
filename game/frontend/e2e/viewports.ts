export interface ViewportProfile {
  name: string;
  width: number;
  height: number;
}

// The 7 mandatory profiles from the UI specification, plus an 8th:
// a landscape phone (844x390) so landscape with a very short height is covered.
export const VIEWPORTS: readonly ViewportProfile[] = [
  { name: 'small-mobile', width: 320, height: 568 },
  { name: 'standard-mobile', width: 375, height: 667 },
  { name: 'modern-mobile', width: 390, height: 844 },
  { name: 'large-mobile', width: 430, height: 932 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1366, height: 768 },
  { name: 'large-desktop', width: 1920, height: 1080 },
  { name: 'mobile-landscape', width: 844, height: 390 },
];
