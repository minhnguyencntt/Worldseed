export interface SignboardParts {
  root: HTMLElement;
  title: HTMLElement;
  subtitle: HTMLElement;
}

/** Wooden signboard with iron rivets: live pixel-font title and a gold subtitle. */
export function createSignboard(titleText: string, subtitleText: string, onTap?: () => void): SignboardParts {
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
  if (onTap) {
    const tap = document.createElement('button');
    tap.type = 'button';
    tap.className = 'signboard__tap';
    tap.setAttribute('data-testid', 'journey-signboard');
    tap.textContent = titleText;
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'touchstart']) {
      tap.addEventListener(type, (e) => e.stopPropagation());
    }
    tap.addEventListener('click', (e) => {
      e.stopPropagation();
      onTap();
    });
    title.appendChild(tap);
  } else {
    title.textContent = titleText;
  }

  const subtitle = document.createElement('p');
  subtitle.className = 'signboard__subtitle';
  subtitle.textContent = subtitleText;

  root.append(title, subtitle);
  return { root, title, subtitle };
}
