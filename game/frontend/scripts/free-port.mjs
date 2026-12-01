// Stops any process listening on a TCP port (default 5180).
// Exits 0 when the port is free afterwards, 1 if it is still held.
import { spawnSync } from 'node:child_process';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.error) return null; // command missing
  return r;
}

function parsePids(text) {
  return [...new Set((text.match(/\d+/g) ?? []).map(Number))].filter(
    (p) => p > 0 && p !== process.pid,
  );
}

export function listeningPids(port) {
  let r = run('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN']);
  if (r) return parsePids(r.stdout ?? '');
  r = run('fuser', [`${port}/tcp`]);
  if (r) return parsePids(`${r.stdout ?? ''}`);
  r = run('ss', ['-ltnpH', `sport = :${port}`]);
  if (r) {
    const pids = [];
    for (const m of (r.stdout ?? '').matchAll(/pid=(\d+)/g)) pids.push(Number(m[1]));
    return [...new Set(pids)].filter((p) => p !== process.pid);
  }
  return [];
}

function canConnect(port) {
  return new Promise((ok) => {
    const done = (v) => {
      c.destroy();
      ok(v);
    };
    const c = connect({ port, host: '127.0.0.1' });
    c.once('connect', () => done(true));
    c.once('error', () => done(false));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function isHeld(port) {
  return listeningPids(port).length > 0 || (await canConnect(port));
}

function kill(pids, signal) {
  for (const pid of pids) {
    try {
      process.kill(pid, signal);
    } catch {
      /* already gone */
    }
  }
}

async function waitFree(port, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!(await isHeld(port))) return true;
    await sleep(100);
  }
  return !(await isHeld(port));
}

export async function freePort(port = 5180) {
  const pids = listeningPids(port);
  if (pids.length === 0 && !(await canConnect(port))) return true;
  kill(pids, 'SIGTERM');
  if (await waitFree(port, 2000)) return true;
  kill(listeningPids(port), 'SIGKILL');
  return waitFree(port, 3000);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 5180);
  const ok = await freePort(port);
  if (!ok) {
    console.error(`Port ${port} is still in use`);
    process.exit(1);
  }
  console.log(`Port ${port} is free`);
}
