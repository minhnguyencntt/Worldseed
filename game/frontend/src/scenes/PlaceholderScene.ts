import heroScene from '../art/hero-scene.webp';

/**
 * Placeholder first scene (world layer, L10). It shows the generated hero scene art as a
 * crisp, scaled background; real first-scene content replaces it later. No shapes are drawn in code.
 */
export function createPlaceholderScene(): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('data-scene', 'placeholder');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Placeholder first scene');
  Object.assign(el.style, {
    position: 'fixed',
    inset: '0',
    zIndex: 'var(--z-L10)',
    background: `#1b2b38 url(${heroScene}) center / cover no-repeat`,
    imageRendering: 'pixelated',
  });
  return el;
}
