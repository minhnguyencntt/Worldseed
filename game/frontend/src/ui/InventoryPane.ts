import type { GameState } from '../room/gameState';
import { ITEM_DEFINITIONS, MAP_ITEM, SEED_BAG_ID } from '../room/items';
import { followMapMark } from '../room/interactions';
import { SHOP_GOODS } from '../room/shops';
import type { LootItem } from '../room/types';
import { createMapPane } from './MapPane';

const ICONS = import.meta.glob('../art/items/*.{webp,png}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/**
 * A bought good's picture is its file in the shop art folder, chosen by the good's id so a save that
 * already owns it gets the same picture. Found items use the item art folder (webp or png).
 */
function iconUrl(item: LootItem): string {
  const good = SHOP_GOODS.find((g) => g.id === item.id);
  if (good) return `${import.meta.env.BASE_URL}art/shop/${good.icon}.webp`;
  // The seed bag is found in the Green Forest; its backpack picture is in the forest art folder.
  if (item.id === SEED_BAG_ID) return `${import.meta.env.BASE_URL}art/forest/seed-bag-backpack.webp`;
  const hit = Object.entries(ICONS).find(([path]) => /\/[^/]+\.(webp|png)$/.test(path) && path.replace(/\.(webp|png)$/, '').endsWith(`/${item.icon}`));
  return hit ? hit[1] : `${import.meta.env.BASE_URL}art/shop/${item.icon}.webp`;
}

export interface InventoryPaneOptions {
  state: GameState;
  onClose?: () => void;
  /** Where the boy is now, matched against each item's usable places. Defaults to nowhere. */
  place?: () => string;
  /** Called once when an item is used at a place where it fits. The pane has already closed. */
  onUse?: (itemId: string) => void;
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
  // The boy's line for a USE that does not fit here. Shown in the pane, hidden until then.
  const boyLine = document.createElement('p');
  boyLine.className = 'inventory__line';
  boyLine.setAttribute('data-boy-line', '');
  boyLine.setAttribute('role', 'status');
  boyLine.hidden = true;
  const scroll = document.createElement('div');
  scroll.className = 'inventory__scroll';
  scroll.setAttribute('data-scroll', '');
  scroll.tabIndex = 0;
  panel.append(head, purse, boyLine, scroll);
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
        const isMap = item.id === MAP_ITEM.id;
        if (isMap) {
          // The whole map row is the tap target: it opens the map view.
          row.className += ' inventory__item--tap';
          row.setAttribute('role', 'button');
          row.setAttribute('aria-label', `Open ${item.name}`);
          row.tabIndex = 0;
          row.addEventListener('click', openMap);
          row.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openMap();
            }
          });
        }
        const img = document.createElement('img');
        img.className = 'inventory__icon';
        img.alt = '';
        img.src = iconUrl(item);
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
        const def = ITEM_DEFINITIONS[item.id];
        if (def && def.usableAt.length > 0) {
          const use = document.createElement('button');
          use.type = 'button';
          use.className = 'inventory__use';
          use.setAttribute('data-action', 'use');
          use.setAttribute('aria-label', `Use ${item.name}`);
          use.textContent = 'USE';
          use.addEventListener('click', () => useItemRow(item.id));
          row.append(use);
        }
        return row;
      }),
    );
  };

  /** USE: where the item fits, the pane closes and the caller uses it; anywhere else the boy says so and the item stays. */
  const useItemRow = (itemId: string) => {
    const def = ITEM_DEFINITIONS[itemId];
    if (!def) return;
    const here = options.place?.() ?? '';
    if (def.usableAt.includes(here)) {
      close();
      options.onUse?.(itemId);
      return;
    }
    boyLine.textContent = def.notHereLine;
    boyLine.hidden = false;
  };

  const close = () => {
    if (!opened) return;
    opened = false;
    map.close();
    root.hidden = true;
    boyLine.hidden = true;
    boyLine.textContent = '';
    scroll.replaceChildren();
    options.onClose?.();
  };
  // Escape closes the map first and the Backpack on the next press. This listener is added before the
  // map's own, so on one Escape it still sees the map open and leaves the Backpack open.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && opened && !map.isOpen()) close();
  };
  document.addEventListener('keydown', onKey);
  closeBtn.addEventListener('click', close);

  const map = createMapPane({ onFollowMark: () => followMapMark(state) });
  root.appendChild(map.root);

  /** Tapping the map row opens the map over the Backpack; the Backpack stays open behind it. */
  function openMap() {
    if (!opened) return;
    map.open();
  }

  return {
    root,
    open() {
      if (!alive || opened) return;
      opened = true;
      state.journal.push('Opened the backpack');
      boyLine.hidden = true;
      boyLine.textContent = '';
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
      map.destroy();
      root.remove();
    },
  };
}
