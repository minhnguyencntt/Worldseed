import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function removeMatching(dir, test) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const removed = [];
  for (const entry of entries) {
    if (!entry.isFile() || !test(entry.name)) continue;
    const p = path.join(dir, entry.name);
    fs.rmSync(p, { force: true });
    removed.push(p);
  }
  return removed;
}

/**
 * Deletes *.png directly in repoRoot and sparkle-*.png directly in frontendRoot.
 * Never recurses, so e2e/screenshots and src/art are never touched.
 */
export function cleanStrays({ repoRoot, frontendRoot }) {
  return [
    ...removeMatching(repoRoot, (n) => n.toLowerCase().endsWith('.png')),
    ...removeMatching(frontendRoot, (n) => /^sparkle-.*\.png$/i.test(n)),
  ];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const frontendRoot = path.resolve(here, '..');
  const repoRoot = path.resolve(frontendRoot, '..', '..');
  const removed = cleanStrays({ repoRoot, frontendRoot });
  console.log(`clean-strays: removed ${removed.length} file(s)`);
}
