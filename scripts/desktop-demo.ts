// Build and launch a macOS desktop app for recording, isolated from the installed app and home.
//   bun scripts/desktop-demo.ts [--home <scratch directory>]
// The script stays alive with the app; stop it when the recording ends.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

if (process.platform !== 'darwin') throw new Error('desktop-demo currently builds a macOS app bundle');
const root = resolve(import.meta.dir, '..');
const homeArg = process.argv.indexOf('--home');
if (homeArg >= 0 && !process.argv[homeArg + 1]) throw new Error('--home needs a directory');
const home = homeArg >= 0 ? resolve(process.argv[homeArg + 1]!) : mkdtempSync(join(tmpdir(), 'seismic-desktop-demo-'));
mkdirSync(home, { recursive: true });
const identity = `im.seismic.demo.${createHash('sha256').update(root).digest('hex').slice(0, 12)}`;
const built = Bun.spawnSync([process.execPath, join(root, 'scripts/build-app.ts'), '--bundles', 'app', '--debug', '--config', JSON.stringify({ identifier: identity })], {
  cwd: root, stdout: 'inherit', stderr: 'inherit',
});
if (built.exitCode !== 0) process.exit(built.exitCode ?? 1);
const program = join(root, 'desktop/target/debug/bundle/macos/Seismic.app/Contents/MacOS/seismic');
console.log(`Desktop demo: ${program}\nIdentity: ${identity}\nHome: ${home}`);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(SEISMIC|OBEYA)_/.test(key)));
const app = Bun.spawn([program], {
  cwd: root,
  env: { ...env, SEISMIC_HOME: home, OBEYA_HOME: home },
  stdout: 'inherit', stderr: 'inherit',
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => app.kill(signal));
process.exit(await app.exited);
