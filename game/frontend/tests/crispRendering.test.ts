import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

const css = readFileSync(resolve(__dirname, '../src/styles.css'), 'utf8');

describe('crisp rendering stylesheet', () => {
  it('overlay text disables font smoothing', () => {
    expect(css).toMatch(/font-smooth:\s*(never|none)/);
    expect(css).toMatch(/-webkit-font-smoothing:\s*none/);
    expect(css).toMatch(/-moz-osx-font-smoothing:\s*grayscale/);
    expect(css).toMatch(/\[data-ui-block\][^{]*\{[^}]*font-smooth:\s*(never|none)/);
  });

  it('pixel assets use pixelated sampling', () => {
    expect(css).toMatch(/(img|canvas)[^{]*\{[^}]*image-rendering:\s*pixelated/);
  });
});
