import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// jsdom has no layout, so the start dialogue's CSS contract is checked directly.
const files = ['dialogue.css', 'room.css', 'screen.css'].map((f) => readFileSync(resolve(__dirname, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''));

function declarations(sel: string): Record<string, string>[] {
  const out: Record<string, string>[] = [];
  for (const css of files) {
    const re = /([^{}]+)\{([^{}]*)\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(css))) {
      if (!m[1].split(',').map((s) => s.trim()).includes(sel)) continue;
      const d: Record<string, string> = {};
      for (const part of m[2].replace(/\/\*[\s\S]*?\*\//g, '').split(';')) {
        const i = part.indexOf(':');
        if (i > 0) d[part.slice(0, i).trim()] = part.slice(i + 1).trim();
      }
      out.push(d);
    }
  }
  return out;
}

describe('start screen dialogue is never clipped', () => {
  const rules = declarations('.start__dialogue');
  const last = (prop: string) => rules.map((r) => r[prop]).filter(Boolean).pop();

  it('has the rule', () => expect(rules.length).toBeGreaterThan(0));

  it('scrolls vertically instead of hiding overflow', () => {
    expect(last('overflow-y')).toBe('auto');
    expect(last('overflow')).not.toBe('hidden');
  });

  it('no rule hides its overflow (cascade order must not matter)', () => {
    for (const r of rules) {
      expect(r['overflow']).not.toBe('hidden');
      expect(r['overflow-y']).not.toBe('hidden');
    }
  });

  it('sizes to its content with no fixed height, truncation or ellipsis', () => {
    for (const r of rules) {
      expect(r['height']).toBeUndefined();
      expect(r['text-overflow']).toBeUndefined();
      expect(r['-webkit-line-clamp']).toBeUndefined();
    }
  });

  it('is allowed to shrink in a flex parent', () => {
    expect(last('min-height')).toMatch(/^0(px)?$|^\d+px$/);
    expect(parseInt(last('min-height') ?? '0', 10)).toBeLessThanOrEqual(24);
  });

  it('keeps its text at body size', () => {
    const p = declarations('.start__dialogue p').map((r) => r['font-size']).filter(Boolean).pop();
    expect(p).toBe('var(--font-body)');
  });
});
