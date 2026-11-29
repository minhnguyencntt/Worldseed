import displayUrl from '../../public/fonts/PressStart2P-Regular.woff2?url';
import bodyUrl from '../../public/fonts/VT323-Regular.woff2?url';
import { bodyText } from './tokens';

export const DISPLAY_FONT_FAMILY = "'Press Start 2P', monospace";
export const BODY_FONT_FAMILY = "'VT323', monospace";

export const fonts = { display: DISPLAY_FONT_FAMILY, body: BODY_FONT_FAMILY } as const;

export const fontGrid = { display: 8, body: bodyText.fontSize } as const;
// Line height for body text (unitless, so it scales with the 16 px body role).
export const BODY_LINE_HEIGHT = bodyText.lineHeight;
// Shared inline style for body text (dialogue, choices, log, labels). Uses the body font only.
export const bodyTextStyle = {
  fontFamily: BODY_FONT_FAMILY,
  fontSize: fontGrid.body,
  lineHeight: BODY_LINE_HEIGHT,
};
export const fontSizes = { display: { sm: 8, md: 16, lg: 24 }, body: { sm: bodyText.fontSize, md: 32 }, introBody: bodyText.fontSize } as const;
export const fontFaceCss = `@font-face{font-family:'Press Start 2P';src:url(${displayUrl}) format('woff2');font-display:block}@font-face{font-family:'VT323';src:url(${bodyUrl}) format('woff2');font-display:block}`;
