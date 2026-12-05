import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const artDir = __dirname;
const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

function boyDescription(): string {
  const md = readFileSync(join(artDir, 'characters.md'), 'utf8');
  const match = md.match(/^##\s+Boy\s*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/m);
  return match ? norm(match[1]) : '';
}

const promptFiles = [
  'boy/boy-idle.prompt.txt', // idle sheet
  'boy/boy-walk.prompt.txt', // walk sheet
  'start-boy.prompt.txt', // start-screen boy
  'boy-portrait.prompt.txt', // portrait
];

describe('boy description consistency', () => {
  const description = boyDescription();

  it('finds the boy description in characters.md', () => {
    expect(description.length).toBeGreaterThan(0);
  });

  it.each(promptFiles)('%s exists', (file) => {
    expect(existsSync(join(artDir, file)), `${file} is missing`).toBe(true);
  });

  it.each(promptFiles)('%s contains the boy description word for word', (file) => {
    const text = norm(readFileSync(join(artDir, file), 'utf8'));
    expect(description.length).toBeGreaterThan(0);
    expect(text.includes(description), `${file} does not contain: "${description}"`).toBe(true);
  });
});
