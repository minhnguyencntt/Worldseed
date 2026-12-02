// Runs vitest, tsc, the full e2e suite and a repeat e2e run, then writes
// VERIFICATION.md from their real output. The report functions are pure and
// exported; main only runs when this file is executed directly.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const NOT_RUN = 'not run';
// Every check this script runs writes suggestions to this throwaway file, never to game/data/worldseed.db.
const THROWAWAY_DB = join(tmpdir(), `worldseed-verify-${process.pid}-${Date.now()}.db`);
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;

function clean(text) {
  return String(text ?? '').replace(ANSI, '');
}

/** Parse the "Tests" summary line of a vitest run. */
export function parseVitestOutput(text) {
  const m = clean(text).match(/^\s*Tests\s+(.*)$/m);
  if (!m) return null;
  const passed = Number((m[1].match(/(\d+)\s+passed/) ?? [])[1] ?? 0);
  const failed = Number((m[1].match(/(\d+)\s+failed/) ?? [])[1] ?? 0);
  if (!/\d/.test(m[1])) return null;
  return { passed, failed, line: m[1].trim() };
}

/** Parse the summary of a Playwright run and count reported console errors. */
export function parsePlaywrightOutput(text) {
  const t = clean(text);
  const p = t.match(/^\s*(\d+)\s+passed\b/m);
  const f = t.match(/^\s*(\d+)\s+failed\b/m);
  if (!p && !f) return null;
  const passed = p ? Number(p[1]) : 0;
  const failed = f ? Number(f[1]) : 0;
  const consoleErrors = (t.match(/^\s*console error:/gim) ?? []).length;
  const line = `${passed} passed` + (failed ? `, ${failed} failed` : '');
  const failingSpecs = [];
  const failingDetails = [];
  const header = /^\s*\d+\)\s.*?(\S+\.spec\.\w+):(\d+):\d+\s+›.*$/gm;
  const heads = [...t.matchAll(header)];
  heads.forEach((m, i) => {
    const id = `${m[1]}:${m[2]}`;
    if (failingSpecs.includes(id)) return;
    failingSpecs.push(id);
    const end = i + 1 < heads.length ? heads[i + 1].index : t.length;
    const block = t.slice(m.index + m[0].length, end);
    const first = block.split('\n').map((l) => l.trim()).find((l) => l !== '' && !/^\d+\s+(failed|passed)\b/.test(l));
    failingDetails.push({ spec: id, message: first ?? '' });
  });
  return { passed, failed, line, consoleErrors, failingSpecs, failingDetails };
}

/** Screenshot files that have no verdict line ("- `file`: PASS|FAIL ...") in the record. */
export function findUnreviewed(files, doc) {
  const reviewed = new Set();
  for (const m of String(doc ?? '').matchAll(/^\s*[-*]\s+`([^`]+)`\s*:\s*(?:PASS|FAIL)\b/gim)) {
    reviewed.add(m[1]);
  }
  return (files ?? []).filter((f) => !reviewed.has(f));
}

/** Exit code after the Playwright runs: nonzero when a screenshot has no verdict or any run failed. */
export function verifyExitCode(files, doc, failures) {
  const missing = findUnreviewed(files, doc);
  return { code: missing.length > 0 || failures > 0 ? 1 : 0, missing };
}

/** True when a status path is inside game/frontend (paths may be relative to it or to the repo root). */
function insideFrontend(path) {
  if (path.startsWith('../') || path.startsWith('/')) return false;
  if (path.startsWith('game/')) return path.startsWith('game/frontend/');
  return true;
}

/** Check the text of `git status --porcelain`: clean, or the changed and untracked file names. */
export function checkTree(status) {
  const files = [];
  for (const line of String(status ?? '').split('\n')) {
    if (!line.trim()) continue;
    const code = line.slice(0, 2);
    let path = line.slice(3);
    if (/[RC]/.test(code)) {
      const i = path.lastIndexOf(' -> ');
      if (i >= 0) path = path.slice(i + 4);
    }
    path = path.trim();
    if (path.length >= 2 && path.startsWith('"') && path.endsWith('"')) {
      path = path.slice(1, -1).replace(/\\(["\\])/g, '$1');
    }
    if (path && insideFrontend(path)) files.push(path);
  }
  return { clean: files.length === 0, files };
}

/** Build one VERIFICATION.md section. exitCode null/undefined => not run. */
export function buildSection({ title, command, kind, exitCode, output, screenshots, existing }) {
  const head = `## ${title}\n\n- Command: \`${command}\`\n`;
  if (exitCode === null || exitCode === undefined) {
    return `${head}- Exit code: ${NOT_RUN}\n- Passed: ${NOT_RUN}\n- Console errors: ${NOT_RUN}\n`;
  }
  let passed;
  let consoleErrors = 'none reported';
  let failingList = '';
  if (kind === 'vitest') {
    const r = parseVitestOutput(output);
    passed = r ? r.line : 'no test summary found in the output';
  } else if (kind === 'tsc') {
    if (exitCode === 0) passed = '1 passed (no type errors)';
    else {
      const n = (clean(output).match(/error TS\d+/g) ?? []).length;
      passed = `0 passed (${n} type errors)`;
    }
  } else {
    const r = parsePlaywrightOutput(output);
    passed = r ? r.line : 'no test summary found in the output';
    if (r && r.consoleErrors > 0) consoleErrors = `${r.consoleErrors} console errors reported`;
    if (r && r.failingSpecs.length > 0) {
      failingList = `- Failing specs:\n${r.failingDetails.map((d) => `  - ${d.spec}${d.message ? ` — ${d.message}` : ''}`).join('\n')}\n`;
    }
  }
  let unreviewedList = '';
  if (screenshots) {
    const todo = findUnreviewed(screenshots, existing);
    if (todo.length > 0) {
      unreviewedList = `\n### Unreviewed screenshots\n\n${todo.map((f) => `- \`${f}\``).join('\n')}\n`;
    }
  }
  return `${head}- Exit code: ${exitCode}\n- Passed: ${passed}\n- Console errors: ${consoleErrors}\n${failingList}${unreviewedList}`;
}

const DEFAULT_INTRO =
  '# Verification\n\n' +
  'Written by `npm run verify` (scripts/verify.mjs). The script clears the Vite dependency cache, starts the dev server for the e2e run, then runs four commands in order: vitest, tsc, the full Playwright e2e run, and the repeat e2e run. Each section below records that command\'s exit code, pass count and console errors. The e2e runs save screenshots to e2e/screenshots/, and the script writes these results to VERIFICATION.md.\n\n';

/**
 * Join sections into the whole document. Pure function of the existing text and
 * the new sections: the existing intro and everything from the Screenshot review
 * heading on are kept byte for byte; only the command sections are replaced.
 */
export function buildDocument(sections, existing = '') {
  const text = String(existing ?? '');
  const firstSection = text.search(/^## /m);
  const intro = firstSection > 0 ? text.slice(0, firstSection) : DEFAULT_INTRO;
  const reviewAt = text.search(/^#{2,3}[ \t]+Screenshot review\b/im);
  const review = reviewAt >= 0 ? text.slice(reviewAt) : '';
  return intro + sections.join('\n') + (review ? '\n' + review : '');
}

function run(command, cwd) {
  const r = spawnSync(command, {
    cwd,
    shell: true,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', CI: '', WORLDSEED_DB_PATH: THROWAWAY_DB },
  });
  const output = `${r.stdout ?? ''}\n${r.stderr ?? ''}`;
  return { exitCode: typeof r.status === 'number' ? r.status : 1, output };
}

/** Delete only the .png files directly in dir; a missing dir is fine and the folder stays. */
export function clearScreenshots(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    if (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return;
    throw e;
  }
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.png')) unlinkSync(resolve(dir, entry.name));
  }
}

/** Remove the Vite dependency cache so a stale one cannot cause a 504 Outdated Optimize Dep. */
export function clearViteCache(root) {
  const dir = resolve(root, 'node_modules', '.vite');
  rmSync(dir, { recursive: true, force: true });
  console.log(`removed Vite cache: ${dir}`);
}

/** The steps that run before VERIFICATION.md is rewritten. The vitest step skips the record check, which would read the previous run's record. */
export function buildPlan() {
  return [
    { title: 'Vitest', command: "npx vitest run --exclude '**/verificationReal.test.ts'", kind: 'vitest' },
    { title: 'tsc', command: 'npx tsc --noEmit', kind: 'tsc' },
    { title: 'Full e2e run', command: 'npm run test:e2e', kind: 'playwright' },
    {
      title: 'Repeat e2e run',
      command: 'node scripts/free-port.mjs 5180 && npx playwright test --repeat-each=2',
      kind: 'playwright',
    },
  ];
}

/** The real-results check, run once the new VERIFICATION.md exists. */
export function recordCheckCommand() {
  return 'npx vitest run src/verificationReal.test.ts';
}

export function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const git = spawnSync('git status --porcelain -- .', { cwd: root, shell: true, encoding: 'utf8' });
  const tree = checkTree(git.stdout ?? '');
  if (!tree.clean) {
    console.error('working tree is not clean; commit or remove these files first:');
    for (const f of tree.files) console.error(`  ${f}`);
    process.exit(1);
  }
  clearViteCache(root);
  const file = resolve(root, 'VERIFICATION.md');
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const shotDir = resolve(root, 'e2e', 'screenshots');
  clearScreenshots(shotDir);
  const listShots = () => (existsSync(shotDir) ? readdirSync(shotDir).filter((f) => /\.(png|webp|jpe?g)$/i.test(f)).sort() : []);
  let failures = 0;
  const sections = buildPlan().map((p) => {
    console.log(`running: ${p.command}`);
    const { exitCode, output } = run(p.command, root);
    console.log(`  exit code ${exitCode}`);
    if (exitCode !== 0) {
      failures += 1;
      console.log(output.split('\n').slice(-40).join('\n'));
    }
    return buildSection({ ...p, exitCode, output, ...(p.title === 'Full e2e run' ? { screenshots: listShots(), existing } : {}) });
  });
  writeFileSync(file, buildDocument(sections, existing));
  console.log('wrote VERIFICATION.md');
  console.log(`running: ${recordCheckCommand()}`);
  const check = run(recordCheckCommand(), root);
  console.log(`  exit code ${check.exitCode}`);
  if (check.exitCode !== 0) {
    console.log(check.output.split('\n').slice(-40).join('\n'));
    failures += 1;
  }
  const result = verifyExitCode(listShots(), existing, failures);
  if (result.missing.length > 0) {
    console.error('screenshots with no verdict line in VERIFICATION.md:');
    for (const f of result.missing) console.error(`  ${f}`);
  }
  process.exitCode = result.code || check.exitCode || 0;
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
if (entry === fileURLToPath(import.meta.url)) main();
