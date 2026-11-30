

import { basename, resolve } from 'node:path';
import index from '../ui/index.html';
import type { DevUi, UiRoute } from './devUi';

const BASE = '/_ui/';
let bundled: Promise<Map<string, Response>> | undefined;



const TAILWIND = 'bun-plugin-tailwind';
const tailwind = (): Promise<Bun.BunPlugin> => import(TAILWIND).then((m) => m.default);

function bundle() {
  return bundled ??= tailwind().then((plugin) => Bun.build({
    entrypoints: [resolve(import.meta.dir, '../ui/index.html')],
    target: 'browser',
    splitting: true,
    minify: true,
    plugins: [plugin],
    define: { 'process.env.NODE_ENV': '"production"' },
    publicPath: BASE,
    naming: { entry: '[name]-[hash].[ext]', chunk: 'chunk-[hash].[ext]', asset: '[name]-[hash].[ext]' },
  })).then((result) => {
    if (!result.success) throw new AggregateError(result.logs, 'Could not bundle Seismic’s UI');
    const files = new Map<string, Response>();
    for (const output of result.outputs) {
      const page = output.type.startsWith('text/html');
      files.set(page ? '/' : `${BASE}${basename(output.path)}`, new Response(output, {
        headers: {
          'content-type': output.type,
          etag: `"${output.hash}"`,
          'cache-control': page ? 'no-cache' : 'public, max-age=31536000, immutable',
        },
      }));
    }
    return files;
  }).catch((error) => {
    bundled = undefined;
    throw error;
  });
}

async function serve(req: Request, page = false) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
  const response = (await bundle()).get(page ? '/' : new URL(req.url).pathname);
  if (!response) return new Response('not found', { status: 404 });
  if (req.headers.get('if-none-match') === response.headers.get('etag')) return new Response(null, { status: 304, headers: response.headers });
  return req.method === 'HEAD' ? new Response(null, { headers: response.headers }) : response.clone();
}

const PAGES = ['/', '/p/*', '/c/*', '/hosts', '/workspaces'] as const;

/** The UI's routes: with `dev` (`--dev`), its development bundle; else the production one. */
export function uiRoutes(dev?: DevUi): Record<string, UiRoute> {
  if (dev) return dev.routes(PAGES);
  const page = index.files ? index : (req: Request) => serve(req, true);
  return { ...Object.fromEntries(PAGES.map((p) => [p, page])), [`${BASE}*`]: (req: Request) => index.files ? new Response('not found', { status: 404 }) : serve(req) };
}
