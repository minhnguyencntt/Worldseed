import { test, expect, type Locator, type Page } from '@playwright/test';
import { waitForLayoutSettled } from './settle';

// The boy's watering line in the garden, on a 320x568 phone and a 568x320 landscape phone, by touch.
// The first watering: once the watering has finished, his line is in the garden dialogue and the journal
// gains that line exactly once, still once after a reload. A tap on the watered plant says the short repeat
// line and adds no journal entry. The line and its journal entry are readable and clear of the top-right
// HUD buttons (inventory, START OVER, WHAT NEXT?).

const STORAGE_KEY = 'worldseed.gameState.v1';
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const GARDEN_TEXT = `${GARDEN} [data-region="dialogue"] [data-dialogue-text]`;
const JOURNAL_SIGNBOARD = `${ROOM} [data-testid="journey-signboard"]`;
const JOURNAL = '[data-journey]';
const JOURNAL_ENTRY = '[data-journey] [data-entry]';
const TOP_RIGHT_BUTTONS = ['[data-inventory-button]', '[data-start-over-button]', '[data-what-next-button]'];
const GROWN_PLANT_KEY = 'garden-grown-plant';

const FIRST_LINE = 'I gave the sprout a drink of water.';
const REPEAT_LINE = 'It has enough water.';
const JOURNAL_BEFORE_WATERING = ['Woke up in my room.', 'Stepped outside', 'Planted a seed in the soil patch.'];

// Garden art points (320x180): where the boy stands on arrival, the cottage door, and the planted patch.
const SPAWN = { x: 165, y: 105 };
const DOOR = { x: 165, y: 95 };
const SPROUT = { x: 56, y: 102 };

const VIEWPORTS = [
  { name: 'portrait 320x568', width: 320, height: 568 },
  { name: 'landscape 568x320', width: 568, height: 320 },
];

type Pt = { x: number; y: number };

/** A started game in the garden with every field the loader needs; the patch holds a planted seed. */
function gardenSave(watered: boolean, journal: string[]): Record<string, unknown> {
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
    watered,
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

/** True while the grown plant is drawn in the garden scene. */
async function grownShown(page: Page): Promise<boolean> {
  return page.evaluate((key) => {
    const games = (window as any).Phaser?.GAMES ?? [];
    for (const g of games) {
      for (const scene of g.scene.getScenes(false)) {
        if (scene.sys?.settings?.key !== 'garden') continue;
        for (const o of scene.children?.list ?? []) {
          if (o.texture?.key === key && o.visible) return true;
        }
      }
    }
    return false;
  }, GROWN_PLANT_KEY);
}

/**
 * The element is readable: inside the screen, its whole text shown (or scrollable on purpose), 16px or
 * larger, not ellipsed, and clear of every top-right HUD button.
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

for (const vp of VIEWPORTS) {
  test.describe(`garden watering line, ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: true, isMobile: true });

    test('the first watering line shows in the garden, is journaled once and stays once after a reload', async ({ page }) => {
      test.setTimeout(240000);
      const errors = collectErrors(page);
      await enterGarden(page, gardenSave(false, JOURNAL_BEFORE_WATERING));
      for (const sel of TOP_RIGHT_BUTTONS) await expect(page.locator(sel), sel).toBeVisible();

      await tapGarden(page, SPROUT);

      // When watering finishes: the grown plant stands and the boy's line is in the garden dialogue.
      await expect.poll(() => grownShown(page), { timeout: 30000 }).toBe(true);
      const line = page.locator(GARDEN_TEXT);
      await expect(line).toHaveText(FIRST_LINE, { timeout: 10000 });
      await expectReadable(line, 'garden watering line');

      // The journal gains the line exactly once, and it is saved.
      const journal = await savedJournal(page);
      expect(journal.filter((l) => l === FIRST_LINE)).toHaveLength(1);
      expect(journal).toHaveLength(JOURNAL_BEFORE_WATERING.length + 1);

      // Reload: the grown plant is still there and the line is still journaled exactly once.
      await page.reload();
      await expect(page.locator(GARDEN_CANVAS)).toBeVisible({ timeout: 15000 });
      await waitForLayoutSettled(page);
      await expect.poll(() => grownShown(page), { timeout: 15000 }).toBe(true);
      expect((await savedJournal(page)).filter((l) => l === FIRST_LINE)).toHaveLength(1);

      // The journal shows it once: the boy walks to the door, then the room's JOURNEY LOG opens the journal.
      await tapGarden(page, DOOR);
      await expect(page.locator(ROOM)).toBeVisible({ timeout: 30000 });
      await waitForLayoutSettled(page);
      await page.locator(JOURNAL_SIGNBOARD).tap();
      await expect(page.locator(JOURNAL)).toBeVisible({ timeout: 10000 });
      const entries = await page.locator(JOURNAL_ENTRY).allTextContents();
      expect(entries.filter((t) => t.trim() === FIRST_LINE)).toHaveLength(1);

      const entry = page.locator(JOURNAL_ENTRY).filter({ hasText: FIRST_LINE });
      await expect(entry).toHaveCount(1);
      await expectReadable(entry, 'journal entry');

      await page.locator(`${JOURNAL} [data-action="close"]`).tap();
      await expect(page.locator(JOURNAL)).toBeHidden();
      expect(errors).toEqual([]);
    });

    test('a tap on the watered plant says the repeat line and adds no journal entry', async ({ page }) => {
      test.setTimeout(120000);
      const errors = collectErrors(page);
      await enterGarden(page, gardenSave(true, [...JOURNAL_BEFORE_WATERING, FIRST_LINE]));
      await expect.poll(() => grownShown(page), { timeout: 15000 }).toBe(true);
      const journalBefore = await savedJournal(page);

      await tapGarden(page, SPROUT);

      const line = page.locator(GARDEN_TEXT);
      await expect(line).toHaveText(REPEAT_LINE, { timeout: 10000 });
      await expectReadable(line, 'garden repeat line');
      expect(await savedJournal(page)).toEqual(journalBefore);
      expect(errors).toEqual([]);
    });
  });
}
