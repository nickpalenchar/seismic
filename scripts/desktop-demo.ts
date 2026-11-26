import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { cargoPath } from './common';

if (process.platform !== 'darwin') throw new Error('desktop-demo currently builds a macOS app bundle');
const root = resolve(import.meta.dir, '..');
const args = process.argv.slice(2);
if (args.length) throw new Error('usage: bun scripts/desktop-demo.ts');
const temp = realpathSync(tmpdir());
const take = mkdtempSync(join(temp, 'seismic-desktop-take-'));
const home = join(take, 'home');
mkdirSync(home);
const takeId = createHash('sha256').update(take).digest('hex').slice(0, 12);
const identity = `im.seismic.demo.${takeId}`;
console.log(`Desktop demo build: ${takeId}\nLauncher PID: ${process.pid}`);
const bundle = join(take, 'Seismic Demo.app');
const isolatedBuild = join(root, 'desktop/target/demo', takeId);
let buildChild: ReturnType<typeof Bun.spawn> | undefined;
let buildCancelled = false;
const cancelBuild = () => {
  buildCancelled = true;
  if (buildChild) {
    try { process.kill(-buildChild.pid, 'SIGTERM'); } catch {}
  }
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, cancelBuild);
const buildStep = async (command: string[]) => {
  if (buildCancelled) throw new Error('desktop demo build cancelled');
  buildChild = Bun.spawn(command, { cwd: root, detached: true, env: { ...process.env, PATH: cargoPath() }, stdout: 'inherit', stderr: 'inherit' });
  const code = await buildChild.exited;
  buildChild = undefined;
  if (buildCancelled) throw new Error('desktop demo build cancelled');
  if (code !== 0) throw new Error(`desktop demo build step failed (${code})`);
};
try {
  await buildStep([process.execPath, join(root, 'scripts/build-app.ts'), '--bundles', 'app', '--debug', '--isolated', takeId, '--config', JSON.stringify({ identifier: identity })]);
  await buildStep(['ditto', join(isolatedBuild, 'cargo/debug/bundle/macos/Seismic.app'), bundle]);
} catch (error) {
  rmSync(take, { recursive: true, force: true });
  throw error;
} finally {
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.off(signal, cancelBuild);
  rmSync(isolatedBuild, { recursive: true, force: true });
}
const program = join(bundle, 'Contents/MacOS/seismic');
let port = 0;
let portLock = '';
for (let attempt = 0; attempt < 100 && !port; attempt++) {
  const probe = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() });
  const candidate = probe.port!;
  probe.stop(true);
  const lock = join(temp, `seismic-desktop-demo-port-${candidate}`);
  try {
    mkdirSync(lock);
    port = candidate;
    portLock = lock;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
}
if (!port) {
  rmSync(bundle, { recursive: true, force: true });
  throw new Error('no free port for the desktop demo');
}
console.log(`Desktop demo: ${program}\nIdentity: ${identity}\nHome: ${home}\nPort: ${port}`);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(SEISMIC|OBEYA)_/.test(key)));
const app = (() => {
  try {
    return Bun.spawn([program], {
      cwd: root,
      detached: true,
      env: { ...env, SEISMIC_HOME: home, OBEYA_HOME: home, SEISMIC_PORT: String(port), SEISMIC_DISABLE_UPDATES: '1' },
      stdout: 'inherit', stderr: 'inherit',
    });
  } catch (error) {
    rmSync(portLock, { recursive: true, force: true });
    rmSync(bundle, { recursive: true, force: true });
    throw error;
  }
})();
const groupAlive = () => {
  try { process.kill(-app.pid, 0); return true; }
  catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
};
const entryPath = join(home, 'server.json');
let sawServer = existsSync(entryPath);
const observeServer = setInterval(() => { sawServer ||= existsSync(entryPath); }, 100);
observeServer.unref();
let closing: Promise<void> | undefined;
let shutdownError: unknown;
async function stopServer(): Promise<boolean> {
  try {
    const entry = JSON.parse(readFileSync(join(home, 'server.json'), 'utf8')) as { url?: string; app?: boolean };
    if (!entry.app || !entry.url?.startsWith('http://127.0.0.1:')) return false;
    const key = readFileSync(join(home, 'owner.key'), 'utf8').trim();
    const answer = await fetch(`${entry.url}/api/stop`, {
      method: 'POST', headers: { 'X-Seismic-Key': key, 'X-Seismic-Stop-Once': '1' }, signal: AbortSignal.timeout(2_000),
    });
    return answer.ok;
  } catch { return false; }
}
async function close(signal: boolean) {
  const startupDeadline = Date.now() + (signal ? 120_000 : 5_000);
  let drainDeadline = 0;
  let asked = false;
  while (true) {
    const entry = existsSync(entryPath);
    sawServer ||= entry;
    if (entry && !asked) {
      asked = await stopServer();
      if (asked) drainDeadline = Date.now() + 17 * 60_000;
    }
    if (!entry && (sawServer || app.exitCode !== null)) break;
    if (!asked && Date.now() >= startupDeadline) {
      if (signal) {
        try { process.kill(-app.pid, 'SIGTERM'); } catch {}
      }
      break;
    }
    if (asked && Date.now() >= drainDeadline) throw new Error(`demo server did not stop; its home is ${home}`);
    await Bun.sleep(250);
  }
  if (app.exitCode === null) app.kill();
  await app.exited;
  if (!sawServer && groupAlive()) {
    try { process.kill(-app.pid, 'SIGTERM'); } catch {}
    const groupDeadline = Date.now() + 10_000;
    while (groupAlive() && Date.now() < groupDeadline) await Bun.sleep(100);
    if (groupAlive()) {
      try { process.kill(-app.pid, 'SIGKILL'); } catch {}
      const killDeadline = Date.now() + 2_000;
      while (groupAlive() && Date.now() < killDeadline) await Bun.sleep(100);
      if (groupAlive()) throw new Error(`demo startup process group did not stop; its home is ${home}`);
    }
  }
  const fallbackDeadline = Date.now() + 10_000;
  while (existsSync(entryPath) && Date.now() < fallbackDeadline) await Bun.sleep(250);
  if (existsSync(entryPath)) throw new Error(`demo server is still running; its home is ${home}`);
}
const startClose = (signal: boolean) => closing ??= close(signal).catch((error: unknown) => {
  shutdownError = error;
  try { if (app.exitCode === null) app.kill(); } catch {}
  const force = setTimeout(() => {
    try { if (app.exitCode === null) app.kill('SIGKILL'); } catch {}
  }, 5_000);
  force.unref();
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { void startClose(true); });
let code = 0;
try {
  code = await app.exited;
  await startClose(false);
} finally {
  clearInterval(observeServer);
  rmSync(portLock, { recursive: true, force: true });
  if (!existsSync(entryPath)) rmSync(bundle, { recursive: true, force: true });
}
if (shutdownError) throw shutdownError;
process.exit(code);
