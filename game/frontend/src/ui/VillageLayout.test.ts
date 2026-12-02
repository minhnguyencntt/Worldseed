// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createVillageLayout, VILLAGE_ARRIVAL_LINES, VILLAGE_SUBTITLE, VILLAGE_TITLE } from './VillageLayout';
import { touchTarget } from './tokens';
import winterPortraitUrl from '../art/winter-boy-portrait.png';

function norm(s: string | null | undefined) {
  return (s ?? '').replace(/\s+/g, ' ').toUpperCase();
}

function build(opts: Partial<Parameters<typeof createVillageLayout>[0]> = {}) {
  const layout = createVillageLayout({ dialogue: VILLAGE_ARRIVAL_LINES, ...opts });
  document.body.replaceChildren(layout.root);
  return layout;
}

beforeEach(() => {
  document.body.replaceChildren();
});

describe('village title, subtitle and arrival lines', () => {
  it('shows the village title and subtitle as live text on the signboard', () => {
    const { root } = build();
    const board = root.querySelector('[data-signboard]');
    expect(board).not.toBeNull();
    expect(norm(board!.textContent)).toContain(norm(VILLAGE_TITLE));
    expect(norm(board!.textContent)).toContain(norm(VILLAGE_SUBTITLE));
    expect(VILLAGE_TITLE.trim().length).toBeGreaterThan(0);
    expect(VILLAGE_SUBTITLE.trim().length).toBeGreaterThan(0);
  });

  it('has the title and subtitle in ALL CAPS, like the other screens', () => {
    expect(VILLAGE_TITLE).toBe(VILLAGE_TITLE.toUpperCase());
    expect(VILLAGE_SUBTITLE).toBe(VILLAGE_SUBTITLE.toUpperCase());
  });

  it('shows every arrival line in full in the dialogue', () => {
    const { root } = build();
    const text = norm(root.querySelector('[data-region="dialogue"]')!.textContent);
    expect(VILLAGE_ARRIVAL_LINES.length).toBeGreaterThan(0);
    for (const line of VILLAGE_ARRIVAL_LINES) expect(text).toContain(norm(line));
  });

  it('keeps the arrival lines in ALL CAPS', () => {
    for (const line of VILLAGE_ARRIVAL_LINES) expect(line).toBe(line.toUpperCase());
  });

  it('shows a long arrival line without truncating it', () => {
    const long = 'THE VILLAGE IS BUSY WITH SHOPPERS AND SNOW. '.repeat(12).trim();
    const { root } = build({ dialogue: [long] });
    expect(norm(root.querySelector('[data-region="dialogue"]')!.textContent)).toContain(long);
  });

  it('replaces the dialogue text with a new line in full', () => {
    const layout = build();
    layout.say('THE WELL BUCKET IS FROZEN.');
    const text = norm(layout.root.querySelector('[data-region="dialogue"]')!.textContent);
    expect(text).toContain('THE WELL BUCKET IS FROZEN.');
    expect(text).not.toContain(norm(VILLAGE_ARRIVAL_LINES[0]));
  });

  it('shows the boy portrait in the dialogue box', () => {
    const { root } = build();
    const portrait = root.querySelector<HTMLImageElement>('[data-region="dialogue"] img[data-dialogue-portrait]');
    expect(portrait).not.toBeNull();
    expect(portrait!.getAttribute('src')).toBe(winterPortraitUrl);
  });
});

describe('village screen structure', () => {
  it('marks the screen as the village screen', () => {
    const { root } = build();
    expect(root.hasAttribute('data-village-screen')).toBe(true);
    expect(root.classList.contains('room')).toBe(true);
    expect(root.classList.contains('village')).toBe(true);
  });

  it('has the wooden-framed scene viewport as the game world host', () => {
    const { root, viewport } = build();
    const region = root.querySelector('[data-region="viewport"]');
    expect(region).not.toBeNull();
    expect(root.querySelectorAll('[data-region="viewport"]')).toHaveLength(1);
    expect(viewport.hasAttribute('data-village-viewport')).toBe(true);
    expect(region!.contains(viewport)).toBe(true);
  });

  it('keeps the signboard, the scene and the dialogue as separate regions', () => {
    const { root } = build();
    const board = root.querySelector('[data-signboard]');
    const viewportRegion = root.querySelector('[data-region="viewport"]');
    const dialogueRegion = root.querySelector('[data-region="dialogue"]');
    expect(board).not.toBeNull();
    expect(viewportRegion).not.toBeNull();
    expect(dialogueRegion).not.toBeNull();
    expect(viewportRegion!.contains(board)).toBe(false);
    expect(dialogueRegion!.contains(board)).toBe(false);
  });

  it('has no text baked into the images: every image is decorative', () => {
    const { root } = build();
    for (const img of root.querySelectorAll('img')) {
      // The portrait is the only image that carries a face; its name is never read out as text.
      expect(img.getAttribute('alt') ?? '', img.getAttribute('src') ?? '').not.toMatch(/village|winter gate|title/i);
    }
    expect(root.querySelector('[data-signboard] img')?.getAttribute('alt') ?? '').toBe('');
  });
});

describe('village action zone', () => {
  it('has exactly one action zone', () => {
    const { root } = build();
    expect(root.querySelectorAll('[data-region="action"]')).toHaveLength(1);
  });

  it('holds only the walking and shell buttons', () => {
    const { root } = build();
    const zone = root.querySelector('[data-region="action"]')!;
    const buttons = [...zone.querySelectorAll('button')];
    expect(buttons).toHaveLength(2);
    expect(buttons.map((b) => b.getAttribute('data-action'))).toEqual(['walk', 'shell']);
    expect(norm(buttons[0].getAttribute('aria-label') || buttons[0].textContent)).toMatch(/WALK/);
    expect(norm(buttons[1].getAttribute('aria-label') || buttons[1].textContent)).toMatch(/SHELL/);
  });

  it('has no other button anywhere on the screen', () => {
    const { root } = build();
    expect(root.querySelectorAll('button')).toHaveLength(2);
  });

  it('has no gold call-to-action button of its own', () => {
    const { root } = build();
    expect(root.querySelector('.start-button')).toBeNull();
    expect(root.querySelector('[class*="gold"], [class*="cta"], [data-cta]')).toBeNull();
  });

  it('calls onWalk when the walking button is pressed', () => {
    const onWalk = vi.fn();
    const { root } = build({ onWalk });
    root.querySelector<HTMLButtonElement>('button[data-action="walk"]')!.click();
    expect(onWalk).toHaveBeenCalledTimes(1);
  });

  it('calls onShell when the shell button is pressed', () => {
    const onShell = vi.fn();
    const { root } = build({ onShell });
    root.querySelector<HTMLButtonElement>('button[data-action="shell"]')!.click();
    expect(onShell).toHaveBeenCalledTimes(1);
  });
});

describe('village touch targets', () => {
  const cssFiles = readdirSync(join(__dirname))
    .filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(join(__dirname, f), 'utf8'));

  /** Declarations of min-width / min-height in rules whose selector mentions the village screen or its buttons. */
  function villageMinSizes(): { prop: string; value: string }[] {
    const out: { prop: string; value: string }[] = [];
    for (const css of cssFiles) {
      const re = /([^{}]+)\{([^{}]*)\}/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(css))) {
        const selector = m[1].replace(/\/\*[\s\S]*?\*\//g, '');
        if (!/village/i.test(selector)) continue;
        for (const d of m[2].matchAll(/(min-width|min-height)\s*:\s*([^;]+);/g)) {
          out.push({ prop: d[1], value: d[2].trim() });
        }
      }
    }
    return out;
  }

  it('declares a minimum width and height of at least 44px for the village buttons', () => {
    const sizes = villageMinSizes();
    for (const prop of ['min-width', 'min-height']) {
      const values = sizes.filter((s) => s.prop === prop);
      expect(values.length, `${prop} declared for the village`).toBeGreaterThan(0);
      for (const v of values) {
        const px = /^(\d+(?:\.\d+)?)px$/.exec(v.value);
        if (px) expect(Number(px[1])).toBeGreaterThanOrEqual(touchTarget);
        else expect(v.value, `${prop} uses the touch target token`).toMatch(/touch-target|--touch/);
      }
    }
  });
});
