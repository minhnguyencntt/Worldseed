import type { Page } from '@playwright/test';

const BAG_SELECTOR = 'button[aria-label="Open inventory"]';

/**
 * Wait until the visible game canvas and the bag button have the same bounding boxes
 * across two consecutive animation frames. Fails with a clear message if the layout
 * never settles within `timeoutMs`.
 */
export async function waitForLayoutSettled(page: Page, timeoutMs = 10000): Promise<void> {
  const result = await page.evaluate(
    ({ bagSelector, timeout }) =>
      new Promise<{ ok: boolean; last: string }>((resolve) => {
        const box = (el: Element | null): string => {
          if (!el) return 'none';
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) return 'none';
          return [r.x, r.y, r.width, r.height].join(',');
        };
        const snapshot = (): string => {
          const canvas = Array.from(document.querySelectorAll('canvas')).find((c) => {
            const r = c.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });
          return `${box(canvas ?? null)}|${box(document.querySelector(bagSelector))}`;
        };
        const start = performance.now();
        let prev = snapshot();
        const step = (): void => {
          requestAnimationFrame(() => {
            const cur = snapshot();
            requestAnimationFrame(() => {
              const next = snapshot();
              if (prev === cur && cur === next) return resolve({ ok: true, last: next });
              prev = next;
              if (performance.now() - start > timeout) return resolve({ ok: false, last: next });
              step();
            });
          });
        };
        step();
      }),
    { bagSelector: BAG_SELECTOR, timeout: timeoutMs },
  );
  if (!result.ok) {
    throw new Error(`waitForLayoutSettled: canvas and bag button boxes kept changing for ${timeoutMs}ms (last: ${result.last})`);
  }
}
