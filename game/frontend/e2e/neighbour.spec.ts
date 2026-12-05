import { test, expect, type Locator, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// Asking the neighbour about the long road, in the home garden, on a 320x568 phone and a 568x320 landscape
// phone, by touch. When the boy reaches the neighbour, an ASK ABOUT THE LONG ROAD button shows. Tapping it opens
// the neighbour's answer with her portrait and talk animation, in a dialogue with a CLOSE button. The answer is
// readable (16px or more, whole or scrollable), the ask and close controls are at least 44x44 and clear of the
// top-right HUD buttons (inventory, START OVER, WHAT NEXT?). Taps behind the open answer do not move the boy.
// After CLOSE the boy walks again, and the journal shows the answer exactly once, still after a reload.
// Walking away from the neighbour, or leaving the garden, without asking removes the button.

const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const ASK = '[data-neighbour-ask]';
const ANSWER = '[data-neighbour-answer]';
const ANSWER_TEXT = '[data-neighbour-answer-text]';
const PORTRAIT = '[data-neighbour-portrait]';
const TALK = '[data-neighbour-talk]';
const CLOSE = '[data-neighbour-close]';
const JOURNAL_SIGNBOARD = `${ROOM} [data-testid="journey-signboard"]`;
const JOURNAL = '[data-journey]';
const JOURNAL_ENTRY = '[data-journey] [data-entry]';
const TOP_RIGHT_BUTTONS = ['[data-inventory-button]', '[data-start-over-button]', '[data-what-next-button]'];

const ASK_LABEL = 'ASK ABOUT THE LONG ROAD';
const ROAD_ANSWER = 'The long road runs past the far hills. I walked it once. Pack warm bread, and start early.';
const JOURNAL_BEFORE_ASKING = ['Woke up in my room.', 'Stepped outside', 'Planted a seed in the soil patch.'];

// Garden art points (320x180): where the boy stands on arrival, the neighbour (her middle, her drawn frame is
// 32x48 standing at x 184, y 62), the gate and the cottage door.
const SPAWN = { x: 165, y: 105 };
const NEIGHBOUR = { x: 184, y: 38 };
const GATE = { x: 160, y: 170 };
const DOOR = { x: 165, y: 95 };

const VIEWPORTS = [
  { name: 'portrait 320x568', width: 320, height: 568 },
  { name: 'landscape 568x320', width: 568, height: 320 },
];

type Pt = { x: number; y: number };

/** A started game in the garden with every field the loader needs; the neighbour has not been asked yet. */
function gardenSave(journal: string[]): Record<string, unknown> {
  return {
    version: 2,
    started: true,
    screen: 'garden',
    position: SPAWN,
    facing: 'down',
    doorUnlocked: true,
    dialogueLine: '',
    looted: [],
    lookedUnder: [],
    opened: [],
    inventory: [],
    purse: 0,
    journal,
    patch: 'planted',
    pot: 'empty',
    backpackOpened: true,
    watered: false,
  };
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()}`));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`);
  });
  return errors;
}

async function enterGarden(page: Page, save: Record<string, unknown>): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ({ key, save }) => {
      localStorage.clear();
      localStorage.setItem(key, JSON.stringify(save));
    },
    { key: STORAGE_KEY, save },
  );
  await page.reload();
  // A started save resumes straight onto the garden: START ADVENTURE is never clicked here.
  await expect(page.locator(GARDEN_CANVAS)).toBeVisible({ timeout: 15000 });
  await waitForLayoutSettled(page);
}

async function savedJournal(page: Page): Promise<string[]> {
  return page.evaluate(
    (key) => (JSON.parse(localStorage.getItem(key) ?? '{}').journal ?? []) as string[],
    STORAGE_KEY,
  );
}

/** A touch on a garden-art point, at the screen position the canvas draws it (integer zoom when it fits). */
async function tapGarden(page: Page, p: Pt): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(GARDEN_CANVAS).boundingBox();
  if (!box) throw new Error('garden canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.touchscreen.tap(box.x + box.width / 2 + (p.x - 160) * zoom, box.y + box.height / 2 + (p.y - 90) * zoom);
}

/** The boy's drawn position in the garden scene, in garden art pixels. */
async function boyAt(page: Page): Promise<Pt | null> {
  return page.evaluate(() => {
    const games = (window as any).Phaser?.GAMES ?? [];
    for (const g of games) {
      for (const scene of g.scene.getScenes(false)) {
        if (scene.sys?.settings?.key !== 'garden') continue;
        for (const o of scene.children?.list ?? []) {
          if (String(o.texture?.key ?? '').startsWith('boy')) return { x: o.x, y: o.y };
        }
      }
    }
    return null;
  });
}

/**
 * The element is readable: inside the screen, its whole text shown (or scrollable on purpose), 16px or
 * larger, not ellipsed, not clipped sideways, and clear of every top-right HUD button.
 */
async function expectReadable(locator: Locator, label: string): Promise<void> {
  await locator.scrollIntoViewIfNeeded();
  const m = await locator.evaluate((el: Element, selectors: string[]) => {
    const node = el as HTMLElement;
    const r = node.getBoundingClientRect();
    const cs = getComputedStyle(node);
    const overlaps = selectors.filter((sel) =>
      Array.from(document.querySelectorAll(sel)).some((h) => {
        const b = h.getBoundingClientRect();
        if (b.width === 0 && b.height === 0) return false;
        return r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
      }),
    );
    return {
      text: node.textContent ?? '',
      inside: r.left >= -0.5 && r.top >= -0.5 && r.right <= window.innerWidth + 0.5 && r.bottom <= window.innerHeight + 0.5,
      overlaps,
      fontSize: parseFloat(cs.fontSize),
      whole: node.scrollHeight <= node.clientHeight + 1 || /auto|scroll/.test(cs.overflowY),
      ellipsis: cs.textOverflow === 'ellipsis',
      fitsWidth: node.scrollWidth <= node.clientWidth + 1,
    };
  }, TOP_RIGHT_BUTTONS);
  expect(m.text.trim(), `${label}: text`).not.toBe('');
  expect(m.inside, `${label}: inside the screen`).toBe(true);
  expect(m.overlaps, `${label}: overlaps the top-right buttons`).toEqual([]);
  expect(m.fontSize, `${label}: font size`).toBeGreaterThanOrEqual(16);
  expect(m.whole, `${label}: whole text shown`).toBe(true);
  expect(m.ellipsis, `${label}: no ellipsis`).toBe(false);
  expect(m.fitsWidth, `${label}: no horizontal clipping`).toBe(true);
}

/** A control is a touch target: at least 44x44 CSS px, inside the screen, clear of the top-right HUD buttons. */
async function expectTouchControl(page: Page, selector: string, label: string): Promise<void> {
  const locator = page.locator(selector);
  await expect(locator, `${label}: shown`).toBeVisible();
  const box = await locator.boundingBox();
  if (!box) throw new Error(`${label}: no box`);
  expect(box.width, `${label}: width`).toBeGreaterThanOrEqual(44);
  expect(box.height, `${label}: height`).toBeGreaterThanOrEqual(44);
  const viewport = page.viewportSize()!;
  const inside = box.x >= -0.5 && box.y >= -0.5 && box.x + box.width <= viewport.width + 0.5 && box.y + box.height <= viewport.height + 0.5;
  expect(inside, `${label}: inside the screen`).toBe(true);

  const overlapping = await page.evaluate(
    ({ sel, hud }) => {
      const r = (document.querySelector(sel) as HTMLElement).getBoundingClientRect();
      return hud.filter((h) =>
        Array.from(document.querySelectorAll(h)).some((n) => {
          const b = n.getBoundingClientRect();
          if (b.width === 0 && b.height === 0) return false;
          return r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
        }),
      );
    },
    { sel: selector, hud: TOP_RIGHT_BUTTONS },
  );
  expect(overlapping, `${label}: overlaps the top-right buttons`).toEqual([]);
}

async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${label}: horizontal overflow`).toBeLessThanOrEqual(0.5);
}

for (const vp of VIEWPORTS) {
  test.describe(`asking the neighbour, ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: true, isMobile: true });

    test('the boy asks, reads the answer, closes it, walks again, and the journal keeps the answer once', async ({ page }) => {
      test.setTimeout(240000);
      const errors = collectErrors(page);
      await enterGarden(page, gardenSave(JOURNAL_BEFORE_ASKING));
      for (const sel of TOP_RIGHT_BUTTONS) await expect(page.locator(sel), sel).toBeVisible();
      await expect(page.locator(ASK)).toHaveCount(0);

      // Tap the neighbour: the boy walks to her, and the ask button shows when he arrives.
      await tapGarden(page, NEIGHBOUR);
      const ask = page.locator(ASK);
      await expect(ask).toHaveText(ASK_LABEL, { timeout: 30000 });
      await expectTouchControl(page, ASK, 'ask button');
      await expectNoHorizontalOverflow(page, 'ask button');

      // Tap ask: her answer opens with her portrait and her talk animation.
      await ask.tap();
      const answer = page.locator(ANSWER);
      await expect(answer).toBeVisible({ timeout: 10000 });
      const text = page.locator(ANSWER_TEXT);
      await expect(text).toHaveText(ROAD_ANSWER, { timeout: 10000 });
      await expectReadable(text, 'neighbour answer');
      await expect(page.locator(PORTRAIT)).toBeVisible();
      await expect(page.locator(TALK)).toBeVisible();
      await expectNoHorizontalOverflow(page, 'open answer');

      // The close control is a touch target too, and clear of the top-right HUD row.
      await expectTouchControl(page, CLOSE, 'close button');

      // Taps behind the open answer do not move the boy.
      const before = await boyAt(page);
      await tapGarden(page, GATE);
      await page.waitForTimeout(1500);
      expect(await boyAt(page), 'boy did not move behind the open answer').toEqual(before);

      // CLOSE removes the answer, and the boy can walk again.
      await page.locator(CLOSE).tap();
      await expect(answer).toHaveCount(0);
      await tapGarden(page, GATE);
      await expect.poll(async () => boyAt(page), { timeout: 15000 }).not.toEqual(before);

      // The journal holds the answer exactly once, and it is still once after a reload.
      const journal = await savedJournal(page);
      expect(journal.filter((l) => l === ROAD_ANSWER)).toHaveLength(1);
      expect(journal).toHaveLength(JOURNAL_BEFORE_ASKING.length + 1);

      await page.reload();
      await expect(page.locator(GARDEN_CANVAS)).toBeVisible({ timeout: 15000 });
      await waitForLayoutSettled(page);
      expect((await savedJournal(page)).filter((l) => l === ROAD_ANSWER)).toHaveLength(1);

      // The journal shows it once: the boy walks to the door, then the room's JOURNEY LOG opens the journal.
      await tapGarden(page, DOOR);
      await expect(page.locator(ROOM)).toBeVisible({ timeout: 30000 });
      await waitForLayoutSettled(page);
      await page.locator(JOURNAL_SIGNBOARD).tap();
      await expect(page.locator(JOURNAL)).toBeVisible({ timeout: 10000 });
      const entries = await page.locator(JOURNAL_ENTRY).allTextContents();
      expect(entries.filter((t) => t.trim() === ROAD_ANSWER)).toHaveLength(1);
      await expectReadable(page.locator(JOURNAL_ENTRY).filter({ hasText: ROAD_ANSWER }), 'journal entry');

      await page.locator(`${JOURNAL} [data-action="close"]`).tap();
      await expect(page.locator(JOURNAL)).toBeHidden();
      expect(errors).toEqual([]);
    });

    test('walking away from the neighbour without asking removes the ask button', async ({ page }) => {
      test.setTimeout(120000);
      const errors = collectErrors(page);
      await enterGarden(page, gardenSave(JOURNAL_BEFORE_ASKING));

      await tapGarden(page, NEIGHBOUR);
      await expect(page.locator(ASK)).toHaveText(ASK_LABEL, { timeout: 30000 });

      await tapGarden(page, GATE);
      await expect(page.locator(ASK)).toHaveCount(0, { timeout: 15000 });
      expect(await savedJournal(page)).toEqual(JOURNAL_BEFORE_ASKING);
      expect(errors).toEqual([]);
    });

    test('leaving the garden without asking removes the ask button', async ({ page }) => {
      test.setTimeout(120000);
      const errors = collectErrors(page);
      await enterGarden(page, gardenSave(JOURNAL_BEFORE_ASKING));

      await tapGarden(page, NEIGHBOUR);
      await expect(page.locator(ASK)).toHaveText(ASK_LABEL, { timeout: 30000 });

      await tapGarden(page, DOOR);
      await expect(page.locator(ROOM)).toBeVisible({ timeout: 30000 });
      await expect(page.locator(ASK)).toHaveCount(0);
      expect(await savedJournal(page)).toEqual(JOURNAL_BEFORE_ASKING);
      expect(errors).toEqual([]);
    });
  });
}
