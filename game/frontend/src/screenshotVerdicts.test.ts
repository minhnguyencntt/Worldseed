import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Every screenshot in e2e/screenshots/ must be listed by file name in
 * VERIFICATION.md with its own verdict (pass or fail) and a note on clipping,
 * overlap, the boy off the roof, animations on their art, and the absence of a
 * START JOURNEY / START EXPLORING button.
 */
const dir = resolve(__dirname, '..', 'e2e', 'screenshots');
const docPath = resolve(__dirname, '..', 'VERIFICATION.md');
const doc = existsSync(docPath) ? readFileSync(docPath, 'utf8') : '';
const files = existsSync(dir) ? readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort() : [];
const lines = doc.split('\n');

const lineFor = (file: string) => lines.find((l) => l.includes(file)) ?? '';

describe('VERIFICATION.md screenshot verdicts', () => {
  it('the verify run produced screenshots', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('does not tell the player to press START JOURNEY or START EXPLORING', () => {
    expect(doc).not.toMatch(/press START (JOURNEY|EXPLORING)/i);
  });

  for (const file of files) {
    it(`${file} has its own verdict and notes on every check`, () => {
      const raw = lineFor(file);
      expect(raw, `${file} is not listed in VERIFICATION.md`).toBeTruthy();
      const l = raw.toLowerCase();
      expect(l, 'verdict').toMatch(/\b(pass|fail)\b/);
      expect(l, 'clipping').toMatch(/clip/);
      expect(l, 'overlap').toMatch(/overlap/);
      expect(l, 'boy / roof').toMatch(/roof|boy/);
      expect(l, 'animations').toMatch(/anim/);
      expect(l, 'start button').toMatch(/start journey|start exploring/);
    });
  }
});
