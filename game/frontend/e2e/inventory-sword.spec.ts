import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { waitForLayoutSettled } from './settle';
import { findHorizontalOverflow } from './geometry';

// Search and loot the wardrobe, open the inventory at every constraints viewport, and check the
// Wooden Practice Sword and Travel Cloak rows are reachable with no horizontal overflow and no overlap.
const ROOM = '[data-room-screen]';
const START = '[data-start-screen]';
const BAR = `${ROOM} [data-action-bar]`;
const DIALOGUE_TEXT = '[data-region="dialogue"] [data-dialogue-text]';

async function tapRoom(page: Page, rx: number, ry: number): Promise<void> {
  await waitForLayoutSettled(page);
  const canvas = page.locator(`${ROOM} [data-region="viewport"] canvas`);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('room canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

for (const vp of VIEWPORTS) {
  test.describe(`inventory shows the sword at ${vp.name} ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('sword and Travel Cloak rows are reachable, no overflow, no overlap', async ({ page }) => {
      test.setTimeout(90000);
      await page.goto('/');
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await waitForLayoutSettled(page);
      await expect(page.locator(START)).toBeVisible();
      await page.getByRole('button', { name: /start adventure/i }).click();
      await expect(page.locator(`${ROOM} [data-region="viewport"] canvas`)).toBeVisible();

      const text = page.locator(DIALOGUE_TEXT);
      await tapRoom(page, 270, 50);
      await expect(page.locator(`${BAR} [data-action="search"]`)).toBeVisible({ timeout: 15000 });
      await waitForLayoutSettled(page);
      await page.locator(`${BAR} [data-action="search"]`).click();
      await expect(text).toHaveText(/sword/i, { timeout: 10000 });
      await waitForLayoutSettled(page);
      await page.locator(`${BAR} [data-action="loot"]`).click();
      await expect(text).toHaveText(/you take/i, { timeout: 10000 });

      const bag = page.getByRole('button', { name: 'Open inventory' });
      await waitForLayoutSettled(page);
      await bag.scrollIntoViewIfNeeded();
      await bag.tap().catch(() => bag.click());
      const inventory = page.locator('[data-inventory]');
      await expect(inventory).toBeVisible({ timeout: 15000 });
      await waitForLayoutSettled(page);

      const rows = ['wooden-practice-sword', 'travel-cloak'];
      for (const id of rows) {
        const row = inventory.locator(`[data-item="${id}"]`).first();
        await expect(row, id).toBeVisible();
        await row.scrollIntoViewIfNeeded();
        const info = await row.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const scroll = el.closest('.inventory__scroll') as HTMLElement | null;
          const s = scroll ? scroll.getBoundingClientRect() : null;
          const vw = document.documentElement.clientWidth;
          const vh = window.innerHeight;
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          const name = el.querySelector('.inventory__name') as HTMLElement | null;
          const desc = el.querySelector('.inventory__desc') as HTMLElement | null;
          return {
            inViewport: r.left >= -0.5 && r.right <= vw + 0.5 && r.top >= -0.5 && r.bottom <= vh + 0.5,
            inScroll: !!s && r.top >= s.top - 0.5 && r.bottom <= s.bottom + 0.5 && r.left >= s.left - 0.5 && r.right <= s.right + 0.5,
            hit: !!top && el.contains(top),
            textClipped: [name, desc].some((n) => !!n && n.scrollWidth > n.clientWidth + 1),
          };
        });
        expect(info.inViewport, `${id} inside viewport`).toBe(true);
        expect(info.inScroll, `${id} inside the scroll area`).toBe(true);
        expect(info.hit, `${id} not covered`).toBe(true);
        expect(info.textClipped, `${id} text clipped`).toBe(false);
      }

      await expect(inventory.locator('[data-item="wooden-practice-sword"] .inventory__name')).toHaveText('Wooden Practice Sword');
      await expect(inventory.locator('[data-item="travel-cloak"] .inventory__name')).toHaveText('Travel Cloak');

      const overflow = await findHorizontalOverflow(page);
      expect(overflow.documentOverflow, `overflow: ${overflow.offenders.join(', ')}`).toBe(false);
      expect(overflow.offenders).toEqual([]);

      // rows inside the list never overlap each other
      const overlaps = await inventory.evaluate((root) => {
        const rs = Array.from(root.querySelectorAll('.inventory__item')).map((e) => e.getBoundingClientRect());
        const out: number[][] = [];
        for (let i = 0; i < rs.length; i++)
          for (let j = i + 1; j < rs.length; j++) {
            const w = Math.min(rs[i].right, rs[j].right) - Math.max(rs[i].left, rs[j].left);
            const h = Math.min(rs[i].bottom, rs[j].bottom) - Math.max(rs[i].top, rs[j].top);
            if (w > 0.5 && h > 0.5) out.push([i, j]);
          }
        // within a row: icon and text must not intersect
        const inner = Array.from(root.querySelectorAll('.inventory__item')).flatMap((row, k) => {
          const a = row.querySelector('.inventory__icon')?.getBoundingClientRect();
          const b = row.querySelector('.inventory__text')?.getBoundingClientRect();
          if (!a || !b) return [];
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          return w > 0.5 && h > 0.5 ? [[k, -1]] : [];
        });
        return [...out, ...inner];
      });
      expect(overlaps).toEqual([]);
    });
  });
}
