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
/** The caller's environment without what would turn the build into a release or checkout build: Seismic's own variables (compiled into the shell), Apple signing and notarization, updater signing. */
function buildEnv(): Record<string, string | undefined> {
  return {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(SEISMIC_|OBEYA_|APPLE_|TAURI_SIGNING_)/.test(key))),
    PATH: cargoPath(),
  };
}
const buildStep = async (command: string[]) => {
  if (buildCancelled) throw new Error('desktop demo build cancelled');
  buildChild = Bun.spawn(command, { cwd: root, detached: true, env: buildEnv(), stdout: 'inherit', stderr: 'inherit' });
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
const shellExited = () => app.exitCode !== null || app.signalCode !== null;
const groupAlive = () => {
  try { process.kill(-app.pid, 0); return true; }
  catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
};
const entryPath = join(home, 'server.json');
let sawServer = existsSync(entryPath);
const observeServer = setInterval(() => { sawServer ||= existsSync(entryPath); }, 100);
observeServer.unref();
/** Whether the server's entry names a live process; an entry whose process has died (a crash after registering) is removed as stale. */
function serverRegistered(): boolean {
  let pid: number | undefined;
  try { pid = (JSON.parse(readFileSync(entryPath, 'utf8')) as { pid?: number }).pid; }
  catch (error) { return (error as NodeJS.ErrnoException).code !== 'ENOENT'; }
  if (!pid) return true;
  try { process.kill(pid, 0); return true; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') return true;
    rmSync(entryPath, { force: true });
    return false;
  }
}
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
/** Waits up to `ms` for `done`, checking every 100 ms. */
async function waitFor(done: () => boolean, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (!done() && Date.now() < deadline) await Bun.sleep(100);
  return done();
}
/** Ends the native shell: SIGTERM, then SIGKILL, which also ends a suspended process. */
async function stopShell() {
  if (shellExited()) return;
  try { app.kill('SIGTERM'); app.kill('SIGCONT'); } catch {}
  if (await waitFor(shellExited, 10_000)) return;
  try { app.kill('SIGKILL'); } catch {}
  await app.exited;
}
/** Ends the detached shell and sidecar process group: SIGTERM (with SIGCONT for a suspended member), then SIGKILL. */
async function stopGroup() {
  if (groupAlive()) {
    try { process.kill(-app.pid, 'SIGTERM'); process.kill(-app.pid, 'SIGCONT'); } catch {}
    if (!await waitFor(() => !groupAlive(), 10_000)) {
      try { process.kill(-app.pid, 'SIGKILL'); } catch {}
      if (!await waitFor(() => !groupAlive(), 2_000)) throw new Error(`demo process group did not stop; its home is ${home}`);
    }
  }
  await stopShell();
  rmSync(entryPath, { force: true });
}
async function close(signal: boolean) {
  const startupDeadline = Date.now() + (signal ? 120_000 : 5_000);
  let drainDeadline = 0;
  let asked = false;
  let unresponsive = false;
  let drainTimedOut = false;
  while (true) {
    sawServer ||= existsSync(entryPath);
    const entry = serverRegistered();
    if (entry && !asked) {
      asked = await stopServer();
      if (asked) drainDeadline = Date.now() + 17 * 60_000;
    }
    if (!entry && (sawServer || shellExited())) break;
    if (!asked && Date.now() >= startupDeadline) { unresponsive = true; break; }
    if (asked && Date.now() >= drainDeadline) { drainTimedOut = true; break; }
    await Bun.sleep(250);
  }
  if (unresponsive || drainTimedOut) await stopGroup();
  else {
    await stopShell();
    if (!sawServer) await stopGroup();
    else if (!await waitFor(() => !serverRegistered(), 10_000)) await stopGroup();
    else if (!await waitFor(() => !groupAlive(), 10_000)) await stopGroup();
  }
  if (drainTimedOut) throw new Error(`demo server did not finish its workers in time and was terminated; its home is ${home}`);
}
const startClose = (signal: boolean) => closing ??= close(signal).catch((error: unknown) => {
  shutdownError = error;
  try { if (!shellExited()) app.kill(); } catch {}
  const force = setTimeout(() => {
    try { if (!shellExited()) app.kill('SIGKILL'); } catch {}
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
  if (!serverRegistered()) rmSync(bundle, { recursive: true, force: true });
}
if (shutdownError) throw shutdownError;
process.exit(code);
