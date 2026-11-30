import { createTitle } from './Title';
import { createDialogue } from './Dialogue';

export interface StartLayoutText {
  title: string;
  tagline: string;
  dialogue: string;
  button: string;
}

export interface StartLayout {
  root: HTMLElement;
  sceneHost: HTMLElement;
  button: HTMLButtonElement;
}

const CORNERS = ['tl', 'tr', 'bl', 'br'] as const;

/** Builds the start screen shell: frame, four corner ornaments and the four regions. */
export function createStartLayout(text: StartLayoutText): StartLayout {
  const root = document.createElement('main');
  root.className = 'start';
  root.setAttribute('data-start-screen', '');

  const frame = document.createElement('div');
  frame.className = 'start__frame';

  for (const c of CORNERS) {
    const o = document.createElement('span');
    o.className = `start__ornament start__ornament--${c}`;
    o.setAttribute('data-ornament', c);
    o.setAttribute('aria-hidden', 'true');
    frame.appendChild(o);
  }

  const content = document.createElement('div');
  content.className = 'start__content';

  const scene = document.createElement('section');
  scene.className = 'start__scene';
  scene.setAttribute('data-region', 'scene');
  const sceneHost = document.createElement('div');
  sceneHost.className = 'start__scene-host';
  scene.appendChild(sceneHost);

  const panel = document.createElement('div');
  panel.className = 'start__panel';

  const title = document.createElement('header');
  title.className = 'start__title';
  title.setAttribute('data-region', 'title');
  title.appendChild(createTitle(text.title, text.tagline).root);

  const dialogue = document.createElement('section');
  dialogue.className = 'start__dialogue';
  dialogue.setAttribute('data-region', 'dialogue');
  const dialogueText = new URLSearchParams(location.search).get('dialogue') ?? text.dialogue;
  dialogue.appendChild(createDialogue(dialogueText).root);

  const buttonRegion = document.createElement('div');
  buttonRegion.className = 'start__button';
  buttonRegion.setAttribute('data-region', 'button');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text.button;
  buttonRegion.appendChild(button);

  panel.append(title, dialogue, buttonRegion);
  content.append(scene, panel);
  frame.appendChild(content);
  root.appendChild(frame);
  return { root, sceneHost, button };
}
