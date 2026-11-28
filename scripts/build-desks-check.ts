import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { cargoPath } from './common';

if (process.platform !== 'darwin') throw new Error('build-desks-check builds a macOS app bundle');
if (process.argv.length > 2) throw new Error('usage: bun scripts/build-desks-check.ts');
const root = resolve(import.meta.dir, '..');

/**
 * This checkout's own bundle identifier: the single-instance guard and the app's system state are keyed
 * by it, so checks in two checkouts at once would otherwise hand their starts to each other's app.
 */
function identifier() {
  return `im.seismic.desks-check.${createHash('sha256').update(root).digest('hex').slice(0, 12)}`;
}

/** The caller's environment without Seismic's own variables, which would be compiled into the shell. */
function buildEnv() {
  return { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(SEISMIC|OBEYA)_/.test(key))), PATH: cargoPath() };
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
console.log(join(root, 'desktop/target/debug/bundle/macos/Seismic.app/Contents/MacOS/seismic'));
