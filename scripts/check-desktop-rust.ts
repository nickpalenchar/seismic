import { resolve } from 'node:path';
import { cargoPath } from './common';

/**
 * The desktop shell's Rust tests without a built server: `cargo test` for `desktop/`, with
 * `externalBin` and `resources` dropped from the Tauri config, as tauri-build otherwise fails on the
 * missing `binaries/seismic-server-<triple>` that `scripts/build-app.ts` stages for a release build.
 * The tests use neither. Extra arguments go to cargo; the script exits with cargo's status.
 * Requires a Rust toolchain (Cargo); Linux also needs the native packages listed in
 * CONTRIBUTING.md under "Cards". `bun install` alone does not provide them.
 * Usage: bun scripts/check-desktop-rust.ts [cargo test arguments]
 */
function main() {
  const test = Bun.spawn(['cargo', 'test', '--manifest-path', 'desktop/Cargo.toml', ...process.argv.slice(2)], {
    cwd: resolve(import.meta.dir, '..'),
    env: { ...process.env, PATH: cargoPath(), TAURI_CONFIG: JSON.stringify({ bundle: { externalBin: null, resources: null } }) },
    stdout: 'inherit',
    stderr: 'inherit',
  });
  return test.exited;
}

process.exit(await main());
