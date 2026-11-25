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
const identity = `im.seismic.demo.${createHash('sha256').update(root).digest('hex').slice(0, 12)}`;
const built = Bun.spawnSync([process.execPath, join(root, 'scripts/build-app.ts'), '--bundles', 'app', '--debug', '--config', JSON.stringify({ identifier: identity })], {
  cwd: root, stdout: 'inherit', stderr: 'inherit',
});
if (built.exitCode !== 0) process.exit(built.exitCode ?? 1);
// The build output is shared with other builds. Run a private copy throughout the recording.
const bundle = join(take, 'Seismic Demo.app');
const copy = Bun.spawnSync(['ditto', join(root, 'desktop/target/debug/bundle/macos/Seismic.app'), bundle], { stdout: 'inherit', stderr: 'inherit' });
if (copy.exitCode !== 0) process.exit(copy.exitCode ?? 1);
const program = join(bundle, 'Contents/MacOS/seismic');
console.log(`Desktop demo: ${program}\nIdentity: ${identity}\nHome: ${home}\nLauncher PID: ${process.pid}`);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(SEISMIC|OBEYA)_/.test(key)));
const app = Bun.spawn([program], {
  cwd: root,
  env: { ...env, SEISMIC_HOME: home, OBEYA_HOME: home, SEISMIC_DISABLE_UPDATES: '1' },
  stdout: 'inherit', stderr: 'inherit',
});
let stopping = false;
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
async function stop() {
  if (stopping) return;
  stopping = true;
  // A signal to the shell alone skips its normal worker-aware shutdown path.
  if (!(await stopServer())) app.kill();
  await app.exited;
  await stopServer(); // catches a server that started while the shell was ending
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { void stop(); });
const code = await app.exited;
await stopServer();
if (!existsSync(join(home, 'server.json'))) rmSync(bundle, { recursive: true, force: true });
process.exit(code);
