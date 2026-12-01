import { test, expect } from '@playwright/test';

for (const [w, h] of [[320, 568], [375, 667]]) {
  test(`start dialogue shows or scrolls to every line at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    const dialogue = page.locator('[data-region="dialogue"]');
    await expect(dialogue).toBeVisible();

    const lines = dialogue.locator('p');
    const n = await lines.count();
    expect(n).toBeGreaterThan(0);

    const info = await dialogue.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { sw: el.scrollWidth, cw: el.clientWidth, oy: cs.overflowY, sh: el.scrollHeight, ch: el.clientHeight };
    });
    expect(info.sw).toBeLessThanOrEqual(info.cw + 1);
    if (info.sh > info.ch + 1) expect(['auto', 'scroll']).toContain(info.oy);

    for (let i = 0; i < n; i++) {
      const line = lines.nth(i);
      await line.scrollIntoViewIfNeeded();
      const b = (await line.boundingBox())!;
      const d = (await dialogue.boundingBox())!;
      expect(b.y).toBeGreaterThanOrEqual(d.y - 1);
      expect(b.y + b.height).toBeLessThanOrEqual(d.y + d.height + 1);
      expect(b.y + b.height).toBeLessThanOrEqual(h + 1);
      const fs = await line.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
      expect(fs).toBeGreaterThanOrEqual(16);
    }

    const btn = (await page.locator('[data-region="button"] button').boundingBox())!;
    expect(btn.width).toBeGreaterThanOrEqual(44);
    expect(btn.height).toBeGreaterThanOrEqual(44);
    expect(btn.y + btn.height).toBeLessThanOrEqual(h + 1);
  });
}
