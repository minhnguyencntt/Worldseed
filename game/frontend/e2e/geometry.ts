import type { Page } from '@playwright/test';

export interface OverflowReport {
  documentOverflow: boolean;
  offenders: string[];
}

export interface OverlapOptions {
  ignoreParentChild?: boolean;
}

/** Horizontal overflow: document wider than the viewport, or elements whose right edge is past it. */
export async function findHorizontalOverflow(page: Page): Promise<OverflowReport> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const vw = doc.clientWidth;
    const describe = (el: Element) => {
      const id = el.id ? `#${el.id}` : '';
      const cls = el.classList.length ? `.${Array.from(el.classList).join('.')}` : '';
      return `${el.tagName.toLowerCase()}${id}${cls}`;
    };
    const offenders: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.right > vw + 0.5) offenders.push(describe(el));
    }
    return { documentOverflow: doc.scrollWidth > vw, offenders };
  });
}

/** Pairs of selectors whose first matching elements intersect with a non-zero area. */
export async function findOverlaps(
  page: Page,
  selectors: string[],
  opts: OverlapOptions = {},
): Promise<Array<[string, string]>> {
  return page.evaluate(
    ({ selectors, ignoreParentChild }) => {
      const items = selectors.flatMap((s) => {
        const el = document.querySelector(s);
        return el ? [{ s, el, r: el.getBoundingClientRect() }] : [];
      });
      const out: Array<[string, string]> = [];
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i];
          const b = items[j];
          if (ignoreParentChild && (a.el.contains(b.el) || b.el.contains(a.el))) continue;
          const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
          const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
          if (w > 0 && h > 0) out.push([a.s, b.s]);
        }
      }
      return out;
    },
    { selectors, ignoreParentChild: !!opts.ignoreParentChild },
  );
}
