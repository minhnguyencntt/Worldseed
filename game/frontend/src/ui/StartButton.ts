import './startButton.css';

export const START_EVENT = 'worldseed:start';

/**
 * The gold START ADVENTURE call to action: a native <button>, so click, Enter and Space
 * all arrive as one click event. Drawn with CSS (a thin frame that must stretch to any size).
 * While the start action is pending the button is disabled and shows aria-busy.
 */
export function createStartButton(label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'start-button';
  button.textContent = label;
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
