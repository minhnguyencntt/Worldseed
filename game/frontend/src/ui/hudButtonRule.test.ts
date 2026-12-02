import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as tokens from './tokens';

const dir = __dirname;
const read = (f: string) => readFileSync(join(dir, f), 'utf8');
const allCss = readdirSync(dir)
  .filter((f) => f.endsWith('.css'))
  .map((f) => ({ f, css: read(f) }));

/** Declaration bodies of plain rules whose selector is exactly `.cls` (no pseudo-class, no child element). */
function rulesFor(css: string, cls: string): string[] {
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    const sels = m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((s) => s.trim());
    if (sels.some((s) => s === `.${cls}`)) out.push(m[2]);
  }
  return out;
}

describe('shared HUD button rule (tokens.ts)', () => {
  it('exports one hudButton rule with a size of at least 44 and the L20 HUD layer', () => {
    const hud = (tokens as Record<string, unknown>).hudButton as { size: number; zIndex: number };
    expect(hud).toBeDefined();
    expect(hud.size).toBeGreaterThanOrEqual(44);
    expect(hud.size).toBeGreaterThanOrEqual(tokens.touchTarget);
    expect(hud.zIndex).toBe(tokens.zIndex.L20);
  });

  it('mirrors the rule in tokens.css with the HUD layer token', () => {
    const css = read('tokens.css');
    const size = /--hud-button-size:\s*(\d+)px/.exec(css);
    expect(size).not.toBeNull();
    expect(Number(size![1])).toBeGreaterThanOrEqual(44);
    expect(css).toMatch(/--hud-button-z:\s*var\(--z-L20\)/);
  });
});

describe('no per-button size, position or z-index values', () => {
  const props = /(^|[;\s])(width|height|top|right|left|bottom|z-index|inset)\s*:/;
  for (const cls of ['inventory-button', 'start-over-button']) {
    it(`${cls} CSS declares none of them itself`, () => {
      for (const { css } of allCss) {
        for (const body of rulesFor(css, cls)) {
          expect(body).not.toMatch(props);
        }
      }
    });
  }

  it('a shared rule sets size, fixed position, safe-area insets and the HUD z-index token', () => {
    const joined = allCss.map((c) => c.css).join('\n');
    expect(joined).toMatch(/--hud-button-size/);
    expect(joined).toMatch(/--hud-button-z/);
    expect(joined).toMatch(/position:\s*fixed/);
    expect(joined).toMatch(/env\(safe-area-inset-top/);
    expect(joined).toMatch(/env\(safe-area-inset-right/);
  });

  it('TypeScript does not set a z-index for either button', () => {
    for (const f of ['InventoryButton.ts', 'StartOverButton.ts']) {
      expect(read(f)).not.toMatch(/style\.zIndex|z-L30|z-index/);
    }
  });

  it('no stylesheet puts either button on a layer other than the HUD token', () => {
    for (const { css } of allCss) {
      for (const cls of ['inventory-button', 'start-over-button']) {
        for (const body of rulesFor(css, cls)) expect(body).not.toMatch(/--z-L(?!20)\d+/);
      }
    }
  });
});
