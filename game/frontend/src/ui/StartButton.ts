import './sprite.css';
import './startButton.css';
import { createSpritePlayer, type SpriteData } from './Sprite';
import sparklesUrl from '../art/sparkles.webp';
import sparklesJson from '../art/sparkles.json';

export const START_EVENT = 'worldseed:start';

const sparklesData = sparklesJson as SpriteData;

/**
 * The gold START ADVENTURE call to action: a native <button>, so click, Enter and Space
 * all arrive as one click event. Drawn with CSS (a thin frame that must stretch to any size).
 * A generated sparkle sprite loops around it without taking pointer input; reduced motion
 * holds frame 0. While the start action is pending the button is disabled and shows aria-busy.
 */
export function createStartButton(label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'start-button';

  const sparkles = document.createElement('span');
  sparkles.className = 'sprite start-button__sparkles';
  sparkles.setAttribute('data-sparkles', '');
  sparkles.setAttribute('data-frame', '0');
  sparkles.setAttribute('aria-hidden', 'true');
  sparkles.style.backgroundImage = `url("${sparklesUrl}")`;
  sparkles.style.backgroundRepeat = 'no-repeat';
  sparkles.style.backgroundSize = `${sparklesData.frameCount * 100}% 100%`;
  sparkles.style.backgroundPosition = '0 0';
  sparkles.style.imageRendering = 'pixelated';

  const showFrame = (i: number) => {
    const p = sparklesData.frameCount > 1 ? (i / (sparklesData.frameCount - 1)) * 100 : 0;
    sparkles.style.backgroundPosition = `${p}% 0`;
    sparkles.setAttribute('data-frame', String(i));
  };
  showFrame(0);
  createSpritePlayer(sparklesData, showFrame);

  const text = document.createElement('span');
  text.className = 'start-button__label';
  text.textContent = label;

  button.append(sparkles, text);
  button.addEventListener('click', () => {
    if (button.disabled) return;
    window.dispatchEvent(new CustomEvent(START_EVENT));
  });
  return button;
}

export function setStartButtonLoading(button: HTMLButtonElement, loading: boolean): void {
  button.disabled = loading;
  button.toggleAttribute('data-loading', loading);
  button.setAttribute('aria-busy', String(loading));
}
