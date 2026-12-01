import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The "Screenshot review" section of VERIFICATION.md must be written from the
 * screenshots of the final verify run: one entry per viewport (all eight) and a
 * plain statement about the last dialogue line at 320x568.
 */
const docPath = resolve(__dirname, '..', 'VERIFICATION.md');
const text = existsSync(docPath) ? readFileSync(docPath, 'utf8') : '';

function section(): string {
  const m = text.match(/^#{2,3}\s+Screenshot review\s*$/im);
  if (!m || m.index === undefined) return '';
  const rest = text.slice(m.index + m[0].length);
  const level = m[0].match(/^#+/)![0].length;
  const next = rest.match(new RegExp(`^#{1,${level}}\\s+`, 'm'));
  return next && next.index !== undefined ? rest.slice(0, next.index) : rest;
}

const VIEWPORTS = ['320x568', '375x667', '390x844', '430x932', '768x1024', '844x390', '1366x768', '1920x1080'];
const body = section();

describe('VERIFICATION.md Screenshot review', () => {
  it('has a Screenshot review section', () => {
    expect(body.trim().length).toBeGreaterThan(200);
  });

  const FAMILIES = ['start', 'flow', 'panes-inventory', 'panes-journey', 'anim-position', 'room'];
  const entryFor = (family: string, vp: string) =>
    body.split('\n').find((l) => l.startsWith(`- ${family} at ${vp}:`)) ?? '';

  for (const family of FAMILIES) {
    for (const vp of VIEWPORTS) {
      it(`${family} at ${vp} has an entry noting overlap, clipping, overflow and hidden controls`, () => {
        const raw = entryFor(family, vp);
        expect(raw, `no entry line for ${family} at ${vp}`).toBeTruthy();
        expect(raw.length).toBeGreaterThan(family.length + vp.length + 40);
        const entry = raw.toLowerCase();
        expect(entry).toMatch(/overlap/);
        expect(entry).toMatch(/clip/);
        expect(entry).toMatch(/overflow/);
        expect(entry).toMatch(/hidden controls/);
        expect(entry).not.toMatch(/no screenshot|could not be checked|coverage gap/);
      });
    }
  }

  for (const vp of ['320x568', '375x667']) {
    it(`states whether the ${vp} dialogue last line is fully visible or clipped`, () => {
      const lines = body.split('\n').filter((l) => l.includes(vp));
      const joined = lines.join('\n').toLowerCase();
      expect(joined).toMatch(/last line/);
      expect(joined).toMatch(/fully visible|not fully visible|clipped|cut off|not clipped|unclipped/);
    });
  }

  it('notes overlap, clipping, horizontal overflow and hidden controls', () => {
    const b = body.toLowerCase();
    expect(b).toMatch(/overlap/);
    expect(b).toMatch(/clip/);
    expect(b).toMatch(/horizontal overflow|overflow/);
    expect(b).toMatch(/hidden|button|control/);
  });

  it('does not claim screenshots were left unopened or from an old run', () => {
    const b = body.toLowerCase();
    expect(b).not.toMatch(/were not opened/);
    expect(b).not.toMatch(/did not re-run/);
    expect(b).not.toMatch(/already saved on the branch/);
  });

  it('says which run the screenshots came from', () => {
    expect(body.toLowerCase()).toMatch(/final (verify|verification) run/);
  });
});
