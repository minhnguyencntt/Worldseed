// Clips for character:boy-sheet. Indices follow BOY_SHEET_LAYOUT.
// BOY_SHEET_CLIPS is the bare frame lists. BOY_CLIPS is the frames-only object
// form the sheet source and generator already write; the manifest parser fills frameRate and repeat.
export const BOY_SHEET_CLIPS = {
  idle: [0, 1],
  'walk-left': [6, 7, 8, 9],
  'walk-right': [2, 3, 4, 5],
  interact: [10, 11, 12],
} as const;

export const BOY_CLIPS = {
  idle: { frames: [...BOY_SHEET_CLIPS.idle] },
  'walk-left': { frames: [...BOY_SHEET_CLIPS['walk-left']] },
  'walk-right': { frames: [...BOY_SHEET_CLIPS['walk-right']] },
  interact: { frames: [...BOY_SHEET_CLIPS.interact] },
};
