import './shopDialog.css';
import type { GameState } from '../room/gameState';
import { buy, SHOPS, type ShopGood } from '../room/shops';
import { touchTarget } from './tokens';

export interface ShopDialogOptions {
  state: GameState;
  /** The stall to open: the id of a shop in SHOPS. Its goods are listed and its name is the heading. */
  shopId: string;
  /** Runs after a purchase goes through. A refused purchase does not call it. */
  onChange?(): void;
  /** Runs once, when the shop closes. */
  onClose?(): void;
}

export interface ShopDialog {
  /** Full-screen backdrop; the panel is its only child. */
  root: HTMLElement;
  /** Idempotent: removes the DOM and all listeners. */
  close(): void;
}

const ICON_BASE = `${import.meta.env.BASE_URL}art/shop/`;
const ITEM_ICONS = import.meta.glob('../art/items/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** A good's picture: its file in the shop art folder, or in the item art folder when it has one there. */
function goodIconUrl(icon: string): string {
  return ITEM_ICONS[`../art/items/${icon}.png`] ?? `${ICON_BASE}${icon}.webp`;
}

/** The kind refusal shown when the purse is too small for a good. */
export function refusalLine(good: ShopGood): string {
  return `YOU NEED ${good.price} COINS FOR THE ${good.name.toUpperCase()}. COME BACK WHEN YOUR PURSE IS FULLER!`;
}

/**
 * Layer C interaction overlay: the market stall. Lists the stall's goods with their pictures, names
 * and prices, and the purse amount. Tapping an affordable good buys it; an unaffordable one is refused
 * kindly and changes nothing. CLOSE, Escape and a tap on the backdrop close it without buying.
 * The backdrop swallows pointer and touch input so the village behind it never receives them.
 */
export function openShopDialog(options: ShopDialogOptions): ShopDialog {
  const { state } = options;
  const shop = SHOPS.find((s) => s.id === options.shopId);
  const shopGoods = shop?.goods ?? [];
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let closed = false;

  const backdrop = document.createElement('div');
  backdrop.className = 'shop-dialog';
  backdrop.setAttribute('data-shop-dialog', '');
  // Inline so the overlay layering holds even if the stylesheet has not loaded yet.
  backdrop.style.position = 'fixed';
  backdrop.style.inset = '0';
  backdrop.style.zIndex = 'var(--z-L40)';

  const panel = document.createElement('div');
  panel.className = 'shop-dialog__panel';
  panel.setAttribute('data-shop-panel', '');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', 'Market stall');

  const head = document.createElement('div');
  head.className = 'shop-dialog__head';
  const title = document.createElement('h2');
  title.className = 'shop-dialog__title';
  title.textContent = shop?.name ?? 'Market Stall';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'shop-dialog__close';
  closeBtn.textContent = 'CLOSE';
  head.append(title, closeBtn);

  const purse = document.createElement('p');
  purse.className = 'shop-dialog__purse';
  const purseLabel = document.createElement('span');
  purseLabel.textContent = 'PURSE';
  const purseValue = document.createElement('span');
  purseValue.className = 'shop-dialog__purse-value';
  purseValue.setAttribute('data-shop-purse', '');
  const purseCoins = document.createElement('span');
  purseCoins.textContent = 'COINS';
  purse.append(purseLabel, ' ', purseValue, ' ', purseCoins);

  const goods = shopGoods.map((good) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'shop-dialog__good';
    row.setAttribute('data-good-id', good.id);
    row.style.minHeight = `${touchTarget}px`;

    const img = document.createElement('img');
    img.className = 'shop-dialog__icon';
    img.alt = '';
    img.src = goodIconUrl(good.icon);

    const text = document.createElement('span');
    text.className = 'shop-dialog__text';
    const name = document.createElement('span');
    name.className = 'shop-dialog__name';
    name.textContent = good.name;
    const price = document.createElement('span');
    price.className = 'shop-dialog__price';
    price.textContent = `${good.price} COINS`;
    text.append(name, price);
    row.append(img, text);
    return row;
  });

  const message = document.createElement('p');
  message.className = 'shop-dialog__message';
  message.setAttribute('data-shop-message', '');
  message.setAttribute('role', 'status');
  message.setAttribute('aria-live', 'polite');

  panel.append(head, purse, ...goods, message);
  backdrop.appendChild(panel);

  const showPurse = () => {
    purseValue.textContent = String(state.purse);
  };

  const tryBuy = (good: ShopGood) => {
    const result = buy(state, good.id);
    if (!result.bought) {
      message.textContent = refusalLine(good);
      return;
    }
    message.textContent = `THE ${good.name.toUpperCase()} IS YOURS. IT IS IN YOUR BACKPACK.`;
    showPurse();
    options.onChange?.();
  };

  goods.forEach((row, i) => {
    const good = shopGoods[i];
    row.addEventListener('click', (e) => {
      e.stopPropagation();
      tryBuy(good);
    });
  });

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeydown);
    backdrop.remove();
    if (previousFocus && previousFocus.isConnected) previousFocus.focus();
    options.onClose?.();
  }

  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    close();
  });

  // A tap on the backdrop (outside the panel) dismisses; taps inside the panel do nothing here.
  backdrop.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target === backdrop) close();
  });

  // The dialog owns pointer and touch input while open: nothing reaches the village behind it.
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend']) {
    backdrop.addEventListener(type, (e) => e.stopPropagation());
  }

  showPurse();
  document.addEventListener('keydown', onKeydown);
  document.body.appendChild(backdrop);
  closeBtn.focus();

  return { root: backdrop, close };
}
