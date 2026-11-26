// Object clips for character:boy-sheet. Indices follow BOY_SHEET_LAYOUT.
// Timing matches the manifest parser defaults: walks and idle loop, interact plays once.
export const BOY_SHEET_CLIPS = {
  'walk-left': { frames: [6, 7, 8, 9], frameRate: 10, repeat: -1 },
  'walk-right': { frames: [2, 3, 4, 5], frameRate: 10, repeat: -1 },
  idle: { frames: [0, 1], frameRate: 4, repeat: -1 },
  interact: { frames: [10, 11, 12], frameRate: 8, repeat: 0 },
};
