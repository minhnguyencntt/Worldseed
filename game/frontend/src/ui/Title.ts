import './title.css';

export interface TitleParts {
  root: HTMLElement;
  heading: HTMLHeadingElement;
  tagline: HTMLElement;
}

/**
 * Title block: sprout on top, WORLDSEED as live pixel-font text wrapped in vines,
 * and the gold tagline below. Vines and sprout are generated art (decoration only).
 */
export function createTitle(titleText: string, taglineText: string): TitleParts {
  const root = document.createElement('div');
  root.className = 'title';

  const sprout = document.createElement('span');
  sprout.className = 'title__sprout';
  sprout.setAttribute('data-title-sprout', '');
  sprout.setAttribute('aria-hidden', 'true');

  const vines = document.createElement('div');
  vines.className = 'title__vines';
  vines.setAttribute('data-title-vines', '');

  const heading = document.createElement('h1');
  heading.className = 'title__text';
  heading.setAttribute('data-title', '');
  heading.textContent = titleText;
  vines.appendChild(heading);

  const tagline = document.createElement('p');
  tagline.className = 'title__tagline';
  tagline.setAttribute('data-tagline', '');
  tagline.textContent = taglineText;

  root.append(sprout, vines, tagline);
  return { root, heading, tagline };
}
