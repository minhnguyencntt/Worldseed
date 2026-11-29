import { fonts, fontSizes, palette } from '../theme';

function phaserFontFamily(stack: string): string {
  return stack.replace(/'/g, '');
}

export const displayTextStyle = {
  fontFamily: phaserFontFamily(fonts.display),
  fontSize: `${fontSizes.display.sm}px`,
  color: palette.cream,
} as const;

export const bodyTextStyle = {
  fontFamily: phaserFontFamily(fonts.body),
  fontSize: `${fontSizes.body.sm}px`,
  color: palette.cream,
} as const;
