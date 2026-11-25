// Build and launch a macOS desktop app for recording, isolated from the installed app and home.
//   bun scripts/desktop-demo.ts [--home <new directory under the system temp directory>]
// The script stays alive with the app; stop it when the recording ends.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';

if (process.platform !== 'darwin') throw new Error('desktop-demo currently builds a macOS app bundle');
const root = resolve(import.meta.dir, '..');
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--home')) throw new Error('usage: bun scripts/desktop-demo.ts [--home <new temp directory>]');
const requestedHome = args.length ? resolve(args[1]!) : undefined;
const temp = realpathSync(tmpdir());
if (requestedHome) {
  const parent = realpathSync(dirname(requestedHome));
  if (parent !== temp && !parent.startsWith(temp + sep)) throw new Error('--home must be a new directory under the system temp directory');
  // An existing path could be a live Seismic home or a symlink to one. Never attach to it.
  if (existsSync(requestedHome)) throw new Error(`demo home already exists: ${requestedHome}`);
}
const take = mkdtempSync(join(temp, 'seismic-desktop-take-'));
const home = requestedHome ?? join(take, 'home');
mkdirSync(home);
const takeId = createHash('sha256').update(take).digest('hex').slice(0, 12);
const identity = `im.seismic.demo.${takeId}`;
const built = Bun.spawnSync([process.execPath, join(root, 'scripts/build-app.ts'), '--bundles', 'app', '--debug', '--isolated', takeId, '--config', JSON.stringify({ identifier: identity })], {
  cwd: root, stdout: 'inherit', stderr: 'inherit',
});
if (built.exitCode !== 0) process.exit(built.exitCode ?? 1);
// The isolated build output cannot be replaced by another build. Run a private copy throughout the recording.
const bundle = join(take, 'Seismic Demo.app');
const isolatedBuild = join(root, 'desktop/target/demo', takeId);
const copy = Bun.spawnSync(['ditto', join(isolatedBuild, 'cargo/debug/bundle/macos/Seismic.app'), bundle], { stdout: 'inherit', stderr: 'inherit' });
if (copy.exitCode !== 0) process.exit(copy.exitCode ?? 1);
rmSync(isolatedBuild, { recursive: true, force: true });
const program = join(bundle, 'Contents/MacOS/seismic');
console.log(`Desktop demo: ${program}\nIdentity: ${identity}\nHome: ${home}\nLauncher PID: ${process.pid}`);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(SEISMIC|OBEYA)_/.test(key)));
const app = Bun.spawn([program], {
  cwd: root,
  detached: true, // terminal Ctrl-C reaches the launcher, not the shell or its server
  env: { ...env, SEISMIC_HOME: home, OBEYA_HOME: home, SEISMIC_DISABLE_UPDATES: '1' },
  stdout: 'inherit', stderr: 'inherit',
});
let closing: Promise<void> | undefined;
async function stopServer(): Promise<boolean> {
  try {
    const entry = JSON.parse(readFileSync(join(home, 'server.json'), 'utf8')) as { url?: string; app?: boolean };
    if (!entry.app || !entry.url?.startsWith('http://127.0.0.1:')) return false;
    const key = readFileSync(join(home, 'owner.key'), 'utf8').trim();
    const answer = await fetch(`${entry.url}/api/stop`, {
      method: 'POST', headers: { 'X-Seismic-Key': key }, signal: AbortSignal.timeout(2_000),
    });
    return answer.ok;
  } catch { return false; }
}
async function close(signal: boolean) {
  const entryPath = join(home, 'server.json');
  const startupDeadline = Date.now() + (signal ? 120_000 : 5_000);
  let drainDeadline = 0;
  let asked = false;
  // A server can publish its entry after the launcher receives a signal. Keep the shell alive
  // until that server can be asked to drain workers, then wait for its entry to go away.
  while (true) {
    const entry = existsSync(entryPath);
    if (entry && !asked) {
      asked = await stopServer();
      if (asked) drainDeadline = Date.now() + 15 * 60_000;
    }
    if (asked && !entry) break;
    if (!asked && Date.now() >= startupDeadline) break;
    if (asked && Date.now() >= drainDeadline) throw new Error(`demo server did not stop; its home is ${home}`);
    await Bun.sleep(250);
  }
  if (app.exitCode === null) app.kill(); // also closes a window showing a remote workspace
  await app.exited;
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => {
  if (closing) { void stopServer(); return; } // a second signal asks the server to stop promptly
  closing = close(true);
});
const code = await app.exited;
await (closing ??= close(false));
if (!existsSync(join(home, 'server.json'))) rmSync(bundle, { recursive: true, force: true });
process.exit(code);
