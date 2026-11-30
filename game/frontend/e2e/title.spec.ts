import { test, expect, type Page } from '@playwright/test';
import { VIEWPORTS } from './viewports';
import { findOverlaps } from './geometry';

// Markup contract for the title block (inside [data-region="title"]):
//   h1[data-title]            live text "WORLDSEED" (pixel font, wood/stone colour)
//   [data-tagline]            live gold tagline (#E5A93B) placed below the title
//   [data-title-vines]        vines decoration around the title
//   [data-title-sprout]       sprout decoration on top of the title
// Scene is [data-region="scene"], the border is .start__frame.
const TITLE = 'h1[data-title]';
const TAGLINE = '[data-tagline]';
const VINES = '[data-title-vines]';
const SPROUT = '[data-title-sprout]';
const SCENE = '[data-region="scene"]';
const REGION = '[data-region="title"]';
const FRAME = '.start__frame';

const LONG_TAGLINE =
  'Plant a tiny seed and watch a whole world grow around you, one wonderful and surprising choice at a time, ' +
  'with Averyveryveryveryveryveryveryveryveryverylongunbrokenwordthatmustwrapproperly. '.repeat(3);

const cases = VIEWPORTS.flatMap((v) => [
  { ...v, orientation: 'portrait', w: Math.min(v.width, v.height), h: Math.max(v.width, v.height) },
  { ...v, orientation: 'landscape', w: Math.max(v.width, v.height), h: Math.min(v.width, v.height) },
]);

type Box = { x: number; y: number; width: number; height: number };
const EPS = 0.5;

async function box(page: Page, sel: string): Promise<Box> {
  const b = await page.locator(sel).first().boundingBox();
  expect(b, `${sel} should be rendered`).not.toBeNull();
  return b!;
}

const intersects = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > EPS &&
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > EPS;

async function checkNoOverflow(page: Page, w: number) {
  const m = await page.evaluate(
    ({ sels }) => {
      const out: Record<string, { sw: number; cw: number }> = {};
      for (const s of sels) {
        const el = document.querySelector(s) as HTMLElement | null;
        if (el) out[s] = { sw: el.scrollWidth, cw: el.clientWidth };
      }
      return { out, docSw: document.documentElement.scrollWidth };
    },
    { sels: [TITLE, TAGLINE, REGION] },
  );
  expect(m.docSw).toBeLessThanOrEqual(w);
  for (const [s, v] of Object.entries(m.out)) {
    expect(v.sw, `${s} scrollWidth <= clientWidth`).toBeLessThanOrEqual(v.cw);
  }
}

async function checkGeometry(page: Page, w: number, h: number, opts: { fullyVisible: boolean }) {
  await expect(page.locator(TITLE)).toBeVisible();
  await expect(page.locator(TAGLINE)).toBeVisible();

  const title = await box(page, TITLE);
  const tagline = await box(page, TAGLINE);
  const scene = await box(page, SCENE);
  const region = await box(page, REGION);

  // inside the viewport
  for (const b of [title, tagline]) {
    expect(b.x).toBeGreaterThanOrEqual(-EPS);
    expect(b.y).toBeGreaterThanOrEqual(-EPS);
    expect(b.x + b.width).toBeLessThanOrEqual(w + EPS);
    expect(b.y + b.height).toBeLessThanOrEqual(h + EPS);
  }

  // tagline is below the title, no overlap between them
  expect(tagline.y).toBeGreaterThanOrEqual(title.y + title.height - EPS);

  // neither overlaps the scene
  expect(intersects(title, scene), 'title overlaps scene').toBe(false);
  expect(intersects(tagline, scene), 'tagline overlaps scene').toBe(false);

  // neither overlaps or crosses the border: they sit inside the frame's inner box
  const inner = await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      x: r.x + parseFloat(cs.borderLeftWidth),
      y: r.y + parseFloat(cs.borderTopWidth),
      width: r.width - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth),
      height: r.height - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth),
    };
  }, FRAME);
  for (const b of [title, tagline]) {
    expect(b.x).toBeGreaterThanOrEqual(inner.x - EPS);
    expect(b.y).toBeGreaterThanOrEqual(inner.y - EPS);
    expect(b.x + b.width).toBeLessThanOrEqual(inner.x + inner.width + EPS);
    expect(b.y + b.height).toBeLessThanOrEqual(inner.y + inner.height + EPS);
  }

  // neither overlaps the corner ornaments
  const orn = page.locator('[data-ornament]');
  for (let i = 0; i < (await orn.count()); i++) {
    const o = (await orn.nth(i).boundingBox())!;
    expect(intersects(title, o), 'title overlaps ornament').toBe(false);
    expect(intersects(tagline, o), 'tagline overlaps ornament').toBe(false);
  }

  expect(await findOverlaps(page, [TITLE, TAGLINE])).toEqual([]);

  if (opts.fullyVisible) {
    // both are inside the title region and not clipped by it (no hidden scroll)
    expect(title.y).toBeGreaterThanOrEqual(region.y - EPS);
    expect(tagline.y + tagline.height).toBeLessThanOrEqual(region.y + region.height + EPS);
    const clip = await page.evaluate(
      (sels) =>
        sels.map((s) => {
          const el = document.querySelector(s) as HTMLElement;
          return { s, sh: el.scrollHeight, ch: el.clientHeight };
        }),
      [TITLE, TAGLINE, REGION],
    );
    for (const c of clip) expect(c.sh, `${c.s} not clipped vertically`).toBeLessThanOrEqual(c.ch + 1);
  }

  await checkNoOverflow(page, w);
}

for (const c of cases) {
  test.describe(`${c.name} ${c.w}x${c.h} ${c.orientation}`, () => {
    test.use({ viewport: { width: c.w, height: c.h } });

    test('title and tagline are live text, fully visible', async ({ page }, info) => {
      await page.goto('/');
      await expect(page.locator(TITLE)).toHaveText('WORLDSEED');
      await expect(page.locator(TAGLINE)).not.toHaveText('');

      const props = await page.evaluate(
        ({ t, g }) => {
          const title = document.querySelector(t) as HTMLElement;
          const tag = document.querySelector(g) as HTMLElement;
          const ts = getComputedStyle(title);
          const gs = getComputedStyle(tag);
          return {
            titleImgs: title.querySelectorAll('img, canvas, svg').length,
            tagImgs: tag.querySelectorAll('img, canvas, svg').length,
            titleFont: ts.fontFamily,
            bodyFont: getComputedStyle(document.body).fontFamily,
            titleSize: parseFloat(ts.fontSize),
            tagSize: parseFloat(gs.fontSize),
            tagColor: gs.color,
            titleColor: ts.color,
            titleFill: ts.webkitTextFillColor,
            titleBgImage: ts.backgroundImage,
            tagWhiteSpace: gs.whiteSpace,
            tagOverflow: gs.textOverflow,
            tagPos: gs.position,
            titlePos: ts.position,
            tagTop: tag.getBoundingClientRect().top,
            titleBottom: title.getBoundingClientRect().bottom,
          };
        },
        { t: TITLE, g: TAGLINE },
      );
      expect(props.titleImgs).toBe(0);
      expect(props.tagImgs).toBe(0);
      expect(props.titleFont).toBeTruthy();
      expect(props.titleSize).toBeGreaterThanOrEqual(24);
      expect(props.tagSize).toBeGreaterThanOrEqual(16);
      expect(props.tagColor).toBe('rgb(229, 169, 59)'); // #E5A93B
      expect(props.titleColor).not.toBe('rgb(229, 169, 59)');
      expect(props.tagWhiteSpace).not.toBe('nowrap');
      expect(props.tagOverflow).not.toBe('ellipsis');
      expect(props.tagPos).not.toBe('absolute');
      expect(props.titlePos).not.toBe('absolute');
      expect(props.tagTop).toBeGreaterThanOrEqual(props.titleBottom - EPS);

      // decoration exists and is not text
      await expect(page.locator(VINES).first()).toBeAttached();
      await expect(page.locator(SPROUT).first()).toBeAttached();
      const sprout = await box(page, SPROUT);
      const t = await box(page, TITLE);
      expect(sprout.y, 'sprout sits on top of the title').toBeLessThanOrEqual(t.y + EPS);

      await checkGeometry(page, c.w, c.h, { fullyVisible: true });
      await page.screenshot({ path: info.outputPath(`title-${c.name}-${c.orientation}.png`) });
    });

    test('very long tagline wraps instead of being cut', async ({ page }, info) => {
      await page.goto('/');
      await expect(page.locator(TAGLINE)).toBeVisible();
      const before = await box(page, TAGLINE);
      await page.evaluate(
        ({ g, text }) => {
          document.querySelector(g)!.textContent = text;
        },
        { g: TAGLINE, text: LONG_TAGLINE },
      );
      const after = await box(page, TAGLINE);
      expect(after.height).toBeGreaterThan(before.height);
      expect(after.width).toBeLessThanOrEqual(c.w);
      await checkGeometry(page, c.w, c.h, { fullyVisible: false });
      await page.screenshot({ path: info.outputPath(`title-long-${c.name}-${c.orientation}.png`) });
    });

    test('larger font scale keeps title and tagline inside', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator(TITLE)).toBeVisible();
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await checkGeometry(page, c.w, c.h, { fullyVisible: false });
    });

    test('decoration animation stops under reduced motion', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      await expect(page.locator(TITLE)).toBeVisible();
      const running = await page.evaluate(
        (sels) =>
          sels.flatMap((s) =>
            Array.from(document.querySelectorAll(s)).flatMap((el) =>
              [el, ...Array.from(el.querySelectorAll('*'))].flatMap((e) =>
                e.getAnimations().filter((a) => a.playState === 'running' && (a as CSSAnimation).animationName),
              ),
            ),
          ).length,
        [VINES, SPROUT],
      );
      expect(running).toBe(0);
    });
  });
}
