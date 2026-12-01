// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer, connect } from 'node:net';
import { resolve } from 'node:path';

const root = resolve(__dirname, '..');
const script = resolve(root, 'scripts/free-port.mjs');

function pickFreePort(): Promise<number> {
  return new Promise((ok, fail) => {
    const s = createServer();
    s.once('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });
}

function isListening(port: number): Promise<boolean> {
  return new Promise((ok) => {
    const c = connect({ port, host: '127.0.0.1' });
    c.once('connect', () => {
      c.destroy();
      ok(true);
    });
    c.once('error', () => ok(false));
  });
}

// The listener runs in its own process: the script kills whatever holds the
// port, and that must not be the test runner itself.
function holdPort(port: number): Promise<ChildProcess> {
  return new Promise((ok, fail) => {
    const child = spawn(
      process.execPath,
      [
        '-e',
        `require('net').createServer().listen(${port},'127.0.0.1',()=>console.log('ready'));setInterval(()=>{},1000)`,
      ],
      { stdio: ['ignore', 'pipe', 'inherit'] },
    );
    child.once('error', fail);
    child.stdout!.once('data', () => ok(child));
  });
}

function runScript(port: number) {
  return spawnSync(process.execPath, [script, String(port)], {
    cwd: root,
    encoding: 'utf8',
    timeout: 30000,
  });
}

describe('free-port script', () => {
  let holder: ChildProcess | undefined;
  afterEach(() => {
    holder?.kill('SIGKILL');
    holder = undefined;
  });

  it('frees a port that a process is listening on and exits 0', async () => {
    const port = await pickFreePort();
    holder = await holdPort(port);
    expect(await isListening(port)).toBe(true);

    const res = runScript(port);

    expect(res.status).toBe(0);
    expect(await isListening(port)).toBe(false);
  }, 40000);

  it('exits 0 when the port is already free', async () => {
    const port = await pickFreePort();
    expect(await isListening(port)).toBe(false);

    const res = runScript(port);

    expect(res.status).toBe(0);
    expect(await isListening(port)).toBe(false);
  }, 40000);

  it('is wired into package.json before the e2e commands', () => {
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts['free-port']).toContain('scripts/free-port.mjs');
    const e2e = pkg.scripts['test:e2e'];
    const pre = pkg.scripts['pretest:e2e'] ?? '';
    expect(/free-port/.test(e2e) || /free-port/.test(pre)).toBe(true);
    expect(e2e).toContain('playwright test');
  });
});
