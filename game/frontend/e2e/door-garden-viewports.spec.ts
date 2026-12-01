import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWPORTS } from './viewports';
import { waitForLayoutSettled } from './settle';

// Room, door choice, LOOK OUTSIDE view and garden at every mandatory viewport (plus a landscape phone):
// DOM geometry assertions (overflow, clipping, overlap, touch size, inside the viewport) and a screenshot each.
const ROOM = '[data-room-screen]';
const GARDEN = '[data-garden-screen]';
const ROOM_CANVAS = `${ROOM} [data-region="viewport"] canvas`;
const GARDEN_CANVAS = `${GARDEN} [data-region="viewport"] canvas`;
const DOOR = { x: 160, y: 170 };
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHOTS_DIR = path.join(__dirname, 'screenshots');
mkdirSync(SHOTS_DIR, { recursive: true });

type ViewName = 'room' | 'door-choice' | 'outside' | 'garden';

interface Rect { x: number; y: number; w: number; h: number }
interface Item { label: string; rect: Rect; sw: number; cw: number; sh: number; ch: number; kind: 'control' | 'text' }

async function collect(page: Page): Promise<{ doc: { sw: number; cw: number; bsw: number }; items: Item[] }> {
  await waitForLayoutSettled(page);
  return page.evaluate(() => {
    const visible = (el: Element): boolean => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
        if ((e as HTMLElement).hidden) return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const describe = (el: Element): string =>
      `${el.tagName.toLowerCase()}${el.getAttribute('data-action') ? `[${el.getAttribute('data-action')}]` : ''}${
        el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''
      } "${(el.textContent ?? '').trim().slice(0, 30)}"`;
    const toItem = (el: Element, kind: 'control' | 'text'): Item => {
      const r = el.getBoundingClientRect();
      const h = el as HTMLElement;
      return {
        label: describe(el), kind,
        rect: { x: r.x, y: r.y, w: r.width, h: r.height },
        sw: h.scrollWidth, cw: h.clientWidth, sh: h.scrollHeight, ch: h.clientHeight,
      };
    };
    const items: Item[] = [];
    const controls = Array.from(document.querySelectorAll('button, a[href], input, textarea, [role="button"]')).filter(visible);
    for (const c of controls) items.push(toItem(c, 'control'));
    // text blocks: visible non-control elements whose own text nodes carry text
    const all = Array.from(document.body.querySelectorAll('*')).filter((el) => {
      if (el.closest('button, a[href], [role="button"], canvas, script, style')) return false;
      const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 0);
      return own && visible(el);
    });
    for (const t of all) items.push(toItem(t, 'text'));
    const de = document.documentElement;
    return { doc: { sw: de.scrollWidth, cw: de.clientWidth, bsw: document.body.scrollWidth }, items };
  });
}

const intersects = (a: Rect, b: Rect): boolean => {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > 1 && oy > 1;
};
const contains = (a: Rect, b: Rect): boolean =>
  a.x <= b.x + 1 && a.y <= b.y + 1 && a.x + a.w >= b.x + b.w - 1 && a.y + a.h >= b.y + b.h - 1;

async function assertGeometry(page: Page, vw: number, vh: number): Promise<void> {
  const { doc, items } = await collect(page);
  // no horizontal overflow
  expect(doc.sw, 'document scrollWidth').toBeLessThanOrEqual(doc.cw);
  expect(doc.bsw, 'body scrollWidth').toBeLessThanOrEqual(doc.cw);
  expect(items.length).toBeGreaterThan(0);

  const problems: string[] = [];
  const controls = items.filter((i) => i.kind === 'control');
  const texts = items.filter((i) => i.kind === 'text');
  expect(controls.length, 'at least one control visible').toBeGreaterThan(0);
  expect(texts.length, 'at least one text block visible').toBeGreaterThan(0);

  for (const i of items) {
    const r = i.rect;
    // fully inside the viewport
    if (r.x < -0.5 || r.y < -0.5 || r.x + r.w > vw + 0.5 || r.y + r.h > vh + 0.5) {
      problems.push(`outside viewport: ${i.label} ${JSON.stringify(r)}`);
    }
    // text not clipped by its own box
    if (i.sw > i.cw + 1 && i.cw > 0) problems.push(`horizontally clipped: ${i.label} sw=${i.sw} cw=${i.cw}`);
    if (i.kind === 'text' && i.sh > i.ch + 1 && i.ch > 0) problems.push(`vertically clipped: ${i.label} sh=${i.sh} ch=${i.ch}`);
    // primary controls 44x44
    if (i.kind === 'control' && (r.w < 43.5 || r.h < 43.5)) problems.push(`touch target too small: ${i.label} ${r.w.toFixed(1)}x${r.h.toFixed(1)}`);
  }
  // overlaps: control/control, text/control, text/text (nested boxes are not overlaps)
  for (let a = 0; a < items.length; a++) {
    for (let b = a + 1; b < items.length; b++) {
      const A = items[a], B = items[b];
      if (A.kind === 'text' && B.kind === 'text' && (contains(A.rect, B.rect) || contains(B.rect, A.rect))) continue;
      if (contains(A.rect, B.rect) && A.kind === 'control' && B.kind === 'text') continue;
      if (intersects(A.rect, B.rect)) problems.push(`overlap: ${A.label} x ${B.label}`);
    }
  }
  expect(problems, problems.join('\n')).toEqual([]);
}

async function clickWorld(page: Page, canvas: string, rx: number, ry: number): Promise<void> {
  await waitForLayoutSettled(page);
  const box = await page.locator(canvas).boundingBox();
  if (!box) throw new Error('canvas has no box');
  const fit = Math.min(box.width / 320, box.height / 180);
  const zoom = fit >= 1 ? Math.floor(fit) : fit;
  await page.mouse.click(box.x + box.width / 2 + (rx - 160) * zoom, box.y + box.height / 2 + (ry - 90) * zoom);
}

async function enterRoom(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForLayoutSettled(page);
  await page.getByRole('button', { name: /start adventure/i }).click();
  await expect(page.locator('[data-start-screen]')).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(ROOM_CANVAS)).toBeVisible({ timeout: 15000 });
  await expect(page.locator('[data-room-viewport][data-canvas-ready="true"]')).toBeVisible({ timeout: 15000 });
}

async function openDoorChoice(page: Page): Promise<void> {
  await clickWorld(page, ROOM_CANVAS, DOOR.x, DOOR.y);
  await expect(page.locator('[data-door-choice]')).toBeVisible({ timeout: 30000 });
}

async function shot(page: Page, view: ViewName, name: string): Promise<void> {
  await waitForLayoutSettled(page);
  await page.screenshot({ path: path.join(SHOTS_DIR, `door-garden-${view}-${name}.png`) });
}

test('the spec covers every mandatory viewport', () => {
  const sizes = VIEWPORTS.map((v) => `${v.width}x${v.height}`);
  for (const s of ['320x568', '375x667', '390x844', '430x932', '768x1024', '1366x768', '1920x1080']) {
    expect(sizes).toContain(s);
  }
});

for (const vp of VIEWPORTS) {
  const size = `${vp.width}x${vp.height}`;
  test.describe(`door and garden views at ${size}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    const run = (view: ViewName, body: (page: Page) => Promise<void>) =>
      test(`${view} view at ${size}`, async ({ page }) => {
        test.setTimeout(90000);
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await enterRoom(page);
        await body(page);
        await shot(page, view, vp.name); // evidence is kept even when the geometry check fails
        await assertGeometry(page, vp.width, vp.height);
        expect(errors, errors.join('\n')).toEqual([]);
      });

    run('room', async (page) => {
      await expect(page.locator(ROOM)).toBeVisible();
    });

    run('door-choice', async (page) => {
      await openDoorChoice(page);
      const choice = page.locator('[data-door-choice]');
      await expect(choice.locator('[data-action="look"]')).toBeVisible();
      await expect(choice.locator('[data-action="go"]')).toBeVisible();
    });

    run('outside', async (page) => {
      await openDoorChoice(page);
      await waitForLayoutSettled(page);
      await page.locator('[data-door-choice] [data-action="look"]').click();
      await expect(page.locator(GARDEN)).toBeVisible();
      await expect(page.locator(GARDEN_CANVAS)).toBeVisible();
      await expect(page.locator('[data-action="back"]')).toBeVisible();
      await page.waitForTimeout(500);
    });

    run('garden', async (page) => {
      await openDoorChoice(page);
      await waitForLayoutSettled(page);
      await page.locator('[data-door-choice] [data-action="go"]').click();
      await expect(page.locator(GARDEN)).toBeVisible();
      await expect(page.locator(ROOM)).toHaveCount(0);
      await expect(page.locator(GARDEN_CANVAS)).toBeVisible();
      await page.waitForTimeout(500);
    });
  });
}

test.describe('door choice buttons at 320x568', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test('LOOK OUTSIDE, GO OUTSIDE and close are inside the viewport, at least 44x44, and do not intersect', async ({ page }) => {
    test.setTimeout(90000);
    await enterRoom(page);
    await openDoorChoice(page);
    const names = ['look', 'go', 'close'] as const;
    const boxes: { name: string; x: number; y: number; width: number; height: number }[] = [];
    for (const name of names) {
      const loc = page.locator(`[data-door-choice] [data-action="${name}"]`);
      await expect(loc).toBeVisible();
      await waitForLayoutSettled(page);
      const b = await loc.boundingBox();
      if (!b) throw new Error(`no box for ${name}`);
      boxes.push({ name, ...b });
    }
    for (const b of boxes) {
      expect(b.x, `${b.name} left`).toBeGreaterThanOrEqual(0);
      expect(b.y, `${b.name} top`).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, `${b.name} right`).toBeLessThanOrEqual(320);
      expect(b.y + b.height, `${b.name} bottom`).toBeLessThanOrEqual(568);
      expect(b.width, `${b.name} width`).toBeGreaterThanOrEqual(44);
      expect(b.height, `${b.name} height`).toBeGreaterThanOrEqual(44);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const c = boxes[j];
        const overlap = a.x < c.x + c.width && c.x < a.x + a.width && a.y < c.y + c.height && c.y < a.y + a.height;
        expect(overlap, `${a.name} overlaps ${c.name}`).toBe(false);
      }
    }
  });
});
