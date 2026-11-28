import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * Previews the user docs (docs/site/) as seismic.im/docs shows them: copies them into the
 * seismic-site checkout and starts its dev server, reachable from other machines. Run it with
 * `bun run docs:preview [--port <n>]`. seismic-site is looked up beside this checkout;
 * SEISMIC_SITE names another location. Edits to docs/site/ need a rerun to be copied again.
 */
async function previewDocs(): Promise<number> {
  const checkout = resolve(dirname(import.meta.dir));
  const site = resolve(process.env.SEISMIC_SITE ?? join(checkout, '..', 'seismic-site'));
  if (!existsSync(join(site, 'package.json'))) {
    console.error(`seismic-site not found at ${site}; clone it there or set SEISMIC_SITE.`);
    return 1;
  }

  const portIndex = process.argv.indexOf('--port');
  const port = (portIndex >= 0 ? process.argv[portIndex + 1] : undefined) ?? '4321';

  const copy = Bun.spawnSync(['sh', 'scripts/fetch-docs.sh'], {
    cwd: site,
    env: { ...process.env, SEISMIC_DOCS_LOCAL: join(checkout, 'docs', 'site') },
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if (copy.exitCode !== 0) return copy.exitCode ?? 1;

  console.log(`Docs at http://localhost:${port}/docs`);
  const server = Bun.spawn(['bun', 'run', 'dev', '--', '--host', '--port', port], {
    cwd: site,
    stdout: 'inherit',
    stderr: 'inherit',
    stdin: 'inherit',
  });
  process.on('SIGINT', () => server.kill());
  return server.exited;
}

process.exit(await previewDocs());
