import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Screenshot review section of VERIFICATION.md.
 *
 * Format: a heading with "review" in it that is NOT a `## ` heading (verificationDoc.test.ts
 * allows exactly four `## ` sections), e.g. `# Screenshot review` or `### Screenshot review`.
 * Below it, one line per viewport (a table row or a bullet) that contains the viewport
 * as WxH and names the five things checked: signboard, room objects, boy, dialogue, button.
 * Each viewport line also carries a severity: critical, high, medium, low or none.
 * Defects are listed with their severity in the same section.
 */
const docPath = resolve(__dirname, '..', 'VERIFICATION.md');
const text = existsSync(docPath) ? readFileSync(docPath, 'utf8') : '';

const VIEWPORTS = [
  '320x568',
  '375x667',
  '390x844',
  '430x932',
  '768x1024',
  '844x390',
  '1366x768',
  '1920x1080',
];

function reviewSection(): string {
  const m = text.match(/^(#|#{3,})[ \t]+[^\n]*review[^\n]*$/im);
  if (!m || m.index === undefined) return '';
  return text.slice(m.index);
}

describe('VERIFICATION.md screenshot review', () => {
  const review = reviewSection();

  it('has a review heading that is not a "## " section', () => {
    expect(review, 'no "# …review" or "### …review" heading found').not.toBe('');
    expect(text).not.toMatch(/^##[ \t]+[^\n]*review/im);
  });

  it('names the screenshot specs reviewed', () => {
    for (const spec of ['room', 'flow', 'panes', 'anim-position']) {
      expect(review.toLowerCase(), `review does not mention "${spec}"`).toContain(spec);
    }
  });

  for (const vp of VIEWPORTS) {
    describe(vp, () => {
      const lines = review.split('\n').filter((l) => l.includes(vp));

      it('has a finding line', () => {
        expect(lines.length, `no line in the review mentions ${vp}`).toBeGreaterThan(0);
      });

      it('says whether signboard, room objects, boy, dialogue and the gold button are visible', () => {
        const joined = lines.join('\n').toLowerCase();
        for (const word of ['signboard', 'room objects', 'boy', 'dialogue', 'button']) {
          expect(joined, `${vp}: missing "${word}"`).toContain(word);
        }
      });

      it('carries a severity', () => {
        const joined = lines.join('\n');
        expect(joined, `${vp}: no severity`).toMatch(/\b(critical|high|medium|low|none)\b/i);
      });
    });
  }

  it('records defects with a severity, or says there are none', () => {
    expect(review).toMatch(/defect/i);
    expect(review).toMatch(/\b(critical|high|medium|low)\b|no defects/i);
  });
});
