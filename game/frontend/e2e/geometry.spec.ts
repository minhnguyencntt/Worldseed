import { test, expect } from '@playwright/test';
import { findHorizontalOverflow, findOverlaps } from './geometry';

// Expected API (to be implemented in ./geometry.ts):
//   findHorizontalOverflow(page): Promise<{ documentOverflow: boolean; offenders: string[] }>
//   findOverlaps(page, selectors: string[], opts?: { ignoreParentChild?: boolean }): Promise<Array<[string, string]>>

const RESET = '<style>*{box-sizing:border-box}body{margin:0}</style>';

test.describe('findHorizontalOverflow', () => {
  test('reports nothing for a page that fits', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.setContent(`${RESET}<div id="a" style="width:100%;height:50px">hello</div>`);
    const r = await findHorizontalOverflow(page);
    expect(r.documentOverflow).toBe(false);
    expect(r.offenders).toEqual([]);
  });

  test('reports a page wider than the viewport and the offending element', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.setContent(`${RESET}<div id="wide" style="width:600px;height:50px">too wide</div>`);
    const r = await findHorizontalOverflow(page);
    expect(r.documentOverflow).toBe(true);
    expect(r.offenders.some((o) => o.includes('wide'))).toBe(true);
  });

  test('reports an element whose right edge is past the viewport even if the document does not scroll', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.setContent(
      `${RESET}<style>html,body{overflow-x:hidden}</style><div id="out" style="position:absolute;left:300px;width:100px;height:20px">x</div>`,
    );
    const r = await findHorizontalOverflow(page);
    expect(r.offenders.some((o) => o.includes('out'))).toBe(true);
  });
});

test.describe('findOverlaps', () => {
  const boxes = (bLeft: number) =>
    `${RESET}<div id="a" style="position:absolute;left:0;top:0;width:100px;height:100px"></div>` +
    `<div id="b" style="position:absolute;left:${bLeft}px;top:0;width:100px;height:100px"></div>`;

  test('reports two elements that intersect', async ({ page }) => {
    await page.setContent(boxes(50));
    const r = await findOverlaps(page, ['#a', '#b']);
    expect(r).toHaveLength(1);
    expect([...r[0]].sort()).toEqual(['#a', '#b']);
  });

  test('reports nothing for two elements that do not overlap', async ({ page }) => {
    await page.setContent(boxes(200));
    expect(await findOverlaps(page, ['#a', '#b'])).toEqual([]);
  });

  test('elements that only touch at an edge (zero area) do not overlap', async ({ page }) => {
    await page.setContent(boxes(100));
    expect(await findOverlaps(page, ['#a', '#b'])).toEqual([]);
  });

  test('parent/child pairs are reported by default and ignored with the option', async ({ page }) => {
    await page.setContent(
      `${RESET}<div id="p" style="width:200px;height:200px"><div id="c" style="width:50px;height:50px"></div></div>`,
    );
    expect(await findOverlaps(page, ['#p', '#c'])).toHaveLength(1);
    expect(await findOverlaps(page, ['#p', '#c'], { ignoreParentChild: true })).toEqual([]);
  });
});
