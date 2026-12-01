export interface SignboardParts {
  root: HTMLElement;
  title: HTMLElement;
  subtitle: HTMLElement;
}

/** Wooden signboard with iron rivets: live pixel-font title and a gold subtitle. */
export function createSignboard(titleText: string, subtitleText: string): SignboardParts {
  const root = document.createElement('header');
  root.className = 'signboard';
  root.setAttribute('data-signboard', '');

  for (const side of ['l', 'r']) {
    const rivet = document.createElement('span');
    rivet.className = `signboard__rivet signboard__rivet--${side}`;
    rivet.setAttribute('aria-hidden', 'true');
    root.appendChild(rivet);
  }

  const title = document.createElement('h1');
  title.className = 'signboard__title';
  title.textContent = titleText;

  const subtitle = document.createElement('p');
  subtitle.className = 'signboard__subtitle';
  subtitle.textContent = subtitleText;

  root.append(title, subtitle);
  return { root, title, subtitle };
}
