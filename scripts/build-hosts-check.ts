import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cargoPath } from './common';

if (process.platform !== 'darwin') throw new Error('build-hosts-check builds a macOS app bundle');
if (process.argv.length > 2) throw new Error('usage: bun scripts/build-hosts-check.ts');
const root = resolve(import.meta.dir, '..');

/**
 * This checkout's own bundle identifier: the single-instance guard and the app's system state are keyed
 * by it, so checks in two checkouts at once would otherwise hand their starts to each other's app.
 */
function identifier() {
  return `im.seismic.hosts-check.${createHash('sha256').update(root).digest('hex').slice(0, 12)}`;
}

/**
 * The caller's environment without Seismic's own variables, which would be compiled into the shell, and
 * with the checkout's own Cargo target: a shared `CARGO_TARGET_DIR` would put another checkout's build
 * at the same path.
 */
function buildEnv() {
  return {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(SEISMIC|OBEYA)_/.test(key))),
    CARGO_TARGET_DIR: join(root, 'desktop/target'),
    PATH: cargoPath(),
  };
}

const config = { identifier: identifier(), bundle: { externalBin: null, resources: null } };
const build = Bun.spawn([process.execPath, 'x', 'tauri', 'build', '--debug', '--bundles', 'app', '--config', JSON.stringify(config)], {
  cwd: join(root, 'desktop'),
  env: buildEnv(),
  stdout: 'inherit',
  stderr: 'inherit',
});
const code = await build.exited;
if (code !== 0) throw new Error(`tauri build failed (exit ${code})`);
const program = join(root, 'desktop/target/debug/bundle/macos/Seismic.app/Contents/MacOS/seismic');
if (!existsSync(program)) throw new Error(`tauri build succeeded, but left no program at ${program}`);
console.log(program);
