import type { GameState } from '../room/gameState';

const ICONS = import.meta.glob('../art/items/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** A bought good's picture is its file in the shop art folder; found items use the item art folder. */
function iconUrl(icon: string): string {
  const hit = Object.entries(ICONS).find(([path]) => path.endsWith(`/${icon}.webp`));
  return hit ? hit[1] : `${import.meta.env.BASE_URL}art/shop/${icon}.webp`;
}

export interface InventoryPaneOptions {
  state: GameState;
  onClose?: () => void;
}

export interface InventoryPane {
  root: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  destroy(): void;
}

/** Modal backpack pane: every looted item with icon, name and description, scrolling inside itself. */
export function createInventoryPane(options: InventoryPaneOptions): InventoryPane {
  const { state } = options;
  const root = document.createElement('div');
  root.className = 'inventory';
  root.setAttribute('data-inventory', '');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Backpack');
  root.style.zIndex = 'var(--z-L40)';
  root.hidden = true;

  const panel = document.createElement('div');
  panel.className = 'inventory__panel';
  const head = document.createElement('div');
  head.className = 'inventory__head';
  const title = document.createElement('h2');
  title.className = 'inventory__title';
  title.textContent = 'Backpack';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'inventory__close';
  closeBtn.setAttribute('data-action', 'close');
  closeBtn.setAttribute('aria-label', 'Close backpack');
  closeBtn.textContent = 'CLOSE';
  head.append(title, closeBtn);
  const purse = document.createElement('p');
  purse.className = 'inventory__purse';
  const purseLabel = document.createElement('span');
  purseLabel.textContent = 'Purse';
  const purseValue = document.createElement('span');
  purseValue.setAttribute('data-purse', '');
  purse.append(purseLabel, ' ', purseValue, ' coins');
  const scroll = document.createElement('div');
  scroll.className = 'inventory__scroll';
  scroll.setAttribute('data-scroll', '');
  scroll.tabIndex = 0;
  panel.append(head, purse, scroll);
  root.appendChild(panel);

  let opened = false;
  let alive = true;

  // The pane owns every pointer event while it exists; the room behind never sees them.
  for (const type of ['pointerdown', 'pointerup', 'click', 'touchstart', 'mousedown']) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }

  const render = () => {
    purseValue.textContent = String(state.purse);
    if (state.inventory.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'inventory__empty';
      empty.textContent = 'Your backpack holds nothing you have looted yet.';
      scroll.replaceChildren(empty);
      return;
    }
    scroll.replaceChildren(
      ...state.inventory.map((item) => {
        const row = document.createElement('div');
        row.className = 'inventory__item';
        row.setAttribute('data-item', item.id);
        const img = document.createElement('img');
        img.className = 'inventory__icon';
        img.alt = '';
        img.src = iconUrl(item.icon);
        const text = document.createElement('div');
        text.className = 'inventory__text';
        const name = document.createElement('p');
        name.className = 'inventory__name';
        name.textContent = item.name;
        const desc = document.createElement('p');
        desc.className = 'inventory__desc';
        desc.textContent = item.description;
        text.append(name, desc);
        row.append(img, text);
        return row;
      }),
    );
  };

  const close = () => {
    if (!opened) return;
    opened = false;
    root.hidden = true;
    scroll.replaceChildren();
    options.onClose?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && opened) close();
  };
  document.addEventListener('keydown', onKey);
  closeBtn.addEventListener('click', close);

  return {
    root,
    open() {
      if (!alive || opened) return;
      opened = true;
      state.journal.push('Opened the backpack');
      render();
      root.hidden = false;
      closeBtn.focus?.();
    },
    close,
    isOpen: () => opened,
    destroy() {
      alive = false;
      opened = false;
      document.removeEventListener('keydown', onKey);
      root.remove();
    },
  };
}
