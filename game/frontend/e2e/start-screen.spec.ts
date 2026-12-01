import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { findOverlaps } from './geometry';

// Markup contract for the start screen:
//   [data-start-screen]            root, fills the viewport
//   [data-region="scene|title|dialogue|button"]  the four regions
//   [data-ornament]                the four corner ornaments
//   the button region contains a <button>
const REGIONS = ['scene', 'title', 'dialogue', 'button'] as const;
const region = (n: string) => `[data-region="${n}"]`;

const LONG =
  'Averyveryveryveryveryveryveryveryveryverylongunbrokenwordthatmustwrap ' +
  'and a very long sentence that keeps going so the title and the dialogue have to grow. '.repeat(6);

const cases = VIEWPORTS.flatMap((v) => [
  { ...v, orientation: 'portrait' as const, w: Math.min(v.width, v.height), h: Math.max(v.width, v.height) },
  { ...v, orientation: 'landscape' as const, w: Math.max(v.width, v.height), h: Math.min(v.width, v.height) },
]);

type Box = { x: number; y: number; width: number; height: number };

async function box(page: Page, sel: string): Promise<Box> {
  const b = await page.locator(sel).first().boundingBox();
  expect(b, `${sel} should be rendered`).not.toBeNull();
  return b!;
}

async function checkLayout(page: Page, w: number, h: number, orientation: string) {
  await expect(page.locator('[data-start-screen]')).toBeVisible();

  // no page scroll
  const sizes = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    sh: document.documentElement.scrollHeight,
    bw: document.body.scrollWidth,
    bh: document.body.scrollHeight,
  }));
  expect(sizes.sw).toBeLessThanOrEqual(w);
  expect(sizes.sh).toBeLessThanOrEqual(h);
  expect(sizes.bw).toBeLessThanOrEqual(w);
  expect(sizes.bh).toBeLessThanOrEqual(h);

  // ornaments inside the safe area (viewport minus env(safe-area-inset-*)) and the screen
  const insets = await page.evaluate(() => {
    const p = document.createElement('div');
    p.style.cssText =
      'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(p);
    const cs = getComputedStyle(p);
    const r = {
      t: parseFloat(cs.paddingTop) || 0,
      r: parseFloat(cs.paddingRight) || 0,
      b: parseFloat(cs.paddingBottom) || 0,
      l: parseFloat(cs.paddingLeft) || 0,
    };
    p.remove();
    return r;
  });
  const ornaments = page.locator('[data-ornament]');
  expect(await ornaments.count()).toBe(4);
  const screen = await box(page, '[data-start-screen]');
  for (let i = 0; i < 4; i++) {
    const o = (await ornaments.nth(i).boundingBox())!;
    expect(o.width).toBeGreaterThan(0);
    expect(o.x).toBeGreaterThanOrEqual(insets.l - 0.5);
    expect(o.y).toBeGreaterThanOrEqual(insets.t - 0.5);
    expect(o.x + o.width).toBeLessThanOrEqual(w - insets.r + 0.5);
    expect(o.y + o.height).toBeLessThanOrEqual(h - insets.b + 0.5);
    expect(o.x).toBeGreaterThanOrEqual(screen.x - 0.5);
    expect(o.y + o.height).toBeLessThanOrEqual(screen.y + screen.height + 0.5);
  }

  // four regions exist, are inside the viewport, and do not intersect
  const boxes: Record<string, Box> = {};
  for (const n of REGIONS) {
    const b = await box(page, region(n));
    boxes[n] = b;
    expect(b.width).toBeGreaterThan(0);
    expect(b.height).toBeGreaterThan(0);
    expect(b.x).toBeGreaterThanOrEqual(-0.5);
    expect(b.y).toBeGreaterThanOrEqual(-0.5);
    expect(b.x + b.width).toBeLessThanOrEqual(w + 0.5);
    expect(b.y + b.height).toBeLessThanOrEqual(h + 0.5);
  }
  expect(await findOverlaps(page, REGIONS.map(region))).toEqual([]);

  // arrangement
  const { scene, title, dialogue, button } = boxes;
  if (orientation === 'portrait') {
    const order = [scene, title, dialogue, button];
    for (let i = 0; i < order.length - 1; i++) {
      expect(order[i].y + order[i].height).toBeLessThanOrEqual(order[i + 1].y + 0.5);
    }
  } else {
    for (const other of [title, dialogue, button]) {
      const sceneLeft = scene.x + scene.width <= other.x + 0.5;
      const sceneRight = other.x + other.width <= scene.x + 0.5;
      expect(sceneLeft || sceneRight, 'scene sits on one side of the other regions').toBe(true);
    }
  }

  // text size and touch target
  const fonts = await page.evaluate((sels) => sels.map((s) => parseFloat(getComputedStyle(document.querySelector(s)!).fontSize)), [
    region('title'),
    region('dialogue'),
  ]);
  for (const f of fonts) expect(f).toBeGreaterThanOrEqual(16);
  const btn = (await page.locator(`${region('button')} button`).first().boundingBox())!;
  expect(btn.width).toBeGreaterThanOrEqual(44);
  expect(btn.height).toBeGreaterThanOrEqual(44);
}

const UNBROKEN = 'W'.repeat(300);
const LONG_TITLE = `${UNBROKEN} ${'WORLDSEED '.repeat(30)}`;
const LONG_TAGLINE = `${'x'.repeat(250)} ${'Plant a seed and grow a world. '.repeat(15)}`;
const LONG_DIALOGUE = `${'Z'.repeat(250)} ${'HELLO TRAVELER I FOUND A TINY SEED. '.repeat(30)}`;

// Long title, tagline and dialogue at each of the 8 required viewports (exact sizes).
for (const v of VIEWPORTS) {
  test.describe(`long text ${v.name} ${v.width}x${v.height}`, () => {
    test.use({ viewport: { width: v.width, height: v.height } });

    test('title, tagline and dialogue wrap inside their boxes', async ({ page }, info) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/?dialogue=${encodeURIComponent(LONG_DIALOGUE)}`);
      await expect(page.locator('[data-start-screen]')).toBeVisible();
      await page.evaluate(
        ({ t, g }) => {
          document.querySelector('[data-title]')!.textContent = t;
          document.querySelector('[data-tagline]')!.textContent = g;
        },
        { t: LONG_TITLE, g: LONG_TAGLINE },
      );
      // let the typewriter finish / skip so the whole text is in the DOM
      await page.keyboard.press('Space');
      await expect(page.locator('[data-dialogue-text]')).toContainText('Z'.repeat(250));

      const m = await page.evaluate(() => {
        const d = document.documentElement;
        return {
          sw: d.scrollWidth,
          cw: d.clientWidth,
          sh: d.scrollHeight,
          ch: d.clientHeight,
          bsw: document.body.scrollWidth,
          bsh: document.body.scrollHeight,
          scrollX: window.scrollX,
          scrollY: window.scrollY,
        };
      });
      expect(m.sw).toBeLessThanOrEqual(m.cw);
      expect(m.bsw).toBeLessThanOrEqual(m.cw);
      expect(m.sh).toBeLessThanOrEqual(m.ch);
      expect(m.bsh).toBeLessThanOrEqual(m.ch);
      expect(m.scrollX).toBe(0);
      expect(m.scrollY).toBe(0);

      const sels = ['[data-title]', '[data-tagline]', '[data-dialogue]', '[data-region="button"]'];
      for (const s of sels) {
        const b = await box(page, s);
        expect(b.width, `${s} width`).toBeGreaterThan(0);
        expect(b.height, `${s} height`).toBeGreaterThan(0);
        expect(b.x, `${s} left`).toBeGreaterThanOrEqual(-0.5);
        expect(b.y, `${s} top`).toBeGreaterThanOrEqual(-0.5);
        expect(b.x + b.width, `${s} right`).toBeLessThanOrEqual(v.width + 0.5);
        expect(b.y + b.height, `${s} bottom`).toBeLessThanOrEqual(v.height + 0.5);
      }
      expect(await findOverlaps(page, sels)).toEqual([]);

      // text stays inside its own box: element content may scroll, but never spill past its box
      const spill = await page.evaluate(() => {
        const out: string[] = [];
        for (const s of ['[data-title]', '[data-tagline]', '[data-dialogue-text]']) {
          const el = document.querySelector(s) as HTMLElement;
          const cs = getComputedStyle(el);
          const scrolls = /(auto|scroll)/.test(cs.overflowX + cs.overflowY);
          // horizontal: content must never exceed the box
          if (el.scrollWidth > el.clientWidth + 1 && !/(auto|scroll)/.test(cs.overflowX)) out.push(`${s} x-spill`);
          // vertical: content may exceed only when the box scrolls (itself or an ancestor within the screen)
          if (el.scrollHeight > el.clientHeight + 1 && !scrolls) {
            let p: HTMLElement | null = el.parentElement;
            let ok = false;
            while (p && p !== document.body) {
              const pc = getComputedStyle(p);
              if (/(auto|scroll)/.test(pc.overflowY) && p.scrollHeight > p.clientHeight) ok = true;
              p = p.parentElement;
            }
            if (!ok) out.push(`${s} y-spill`);
          }
        }
        return out;
      });
      expect(spill).toEqual([]);

      const fs = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-dialogue-text]')!).fontSize));
      expect(fs).toBeGreaterThanOrEqual(16);

      await page.screenshot({ path: info.outputPath(`long-text-${v.name}.png`) });
    });
  });
}

for (const c of cases) {
  test.describe(`${c.name} ${c.w}x${c.h} ${c.orientation}`, () => {
    test.use({ viewport: { width: c.w, height: c.h } });

    test('start screen layout', async ({ page }, info) => {
      await page.goto('/');
      await checkLayout(page, c.w, c.h, c.orientation);
      await page.screenshot({ path: info.outputPath(`start-${c.name}-${c.orientation}.png`) });
    });

    test('start screen with long text', async ({ page }, info) => {
      await page.goto('/');
      await expect(page.locator('[data-start-screen]')).toBeVisible();
      await page.evaluate((text) => {
        for (const n of ['title', 'dialogue']) {
          const el = document.querySelector(`[data-region="${n}"]`)!;
          const target = el.querySelector('h1, p, [data-text]') ?? el;
          target.textContent = text;
        }
      }, LONG);
      await checkLayout(page, c.w, c.h, c.orientation);
      await page.screenshot({ path: info.outputPath(`start-long-${c.name}-${c.orientation}.png`) });
    });
  });
}
