import { fontFaceCss } from './fonts';

export async function loadFonts(): Promise<void> {
  if (!document.getElementById('theme-fonts')) {
    const style = document.createElement('style');
    style.id = 'theme-fonts';
    style.textContent = fontFaceCss;
    document.head.appendChild(style);
  }
  if (!document.fonts) return;
  await Promise.all([
    document.fonts.load('16px "Press Start 2P"'),
    document.fonts.load('16px VT323'),
  ]);
}
