import displayUrl from '../../public/fonts/PressStart2P-Regular.woff2?url';
import bodyUrl from '../../public/fonts/VT323-Regular.woff2?url';

export const fonts = { display: "'Press Start 2P', monospace", body: "'VT323', monospace" } as const;

export const fontGrid = { display: 8, body: 16 } as const;
export const fontSizes = { display: { sm: 8, md: 16, lg: 24 }, body: { sm: 16, md: 32 } } as const;
export const fontFaceCss = `@font-face{font-family:'Press Start 2P';src:url(${displayUrl}) format('woff2');font-display:block}@font-face{font-family:'VT323';src:url(${bodyUrl}) format('woff2');font-display:block}`;
