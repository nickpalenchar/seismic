import type { ServerWebSocket } from 'bun';
import index from '../ui/index.html';
import { hostname, LOCAL_HOSTS } from './access';

export interface HmrSocket {
  hmr: true;
  upstream?: WebSocket;
  queued: (string | Buffer)[];
}

interface Upgrader {
  upgrade(req: Request, options: { data: HmrSocket }): boolean;
}

export type UiRoute = Bun.HTMLBundle | ((req: Request, server: Upgrader) => Response | Promise<Response> | undefined);

const PLAIN = { 'content-type': 'text/plain; charset=utf-8' };
const HTML = { 'content-type': 'text/html; charset=utf-8' };

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The UI with `--dev`: Bun's development bundle (HMR, the page's console in Seismic's output),
 * served to this machine and to the hosts in `--allowed-hosts`.
 *
 * Bun's dev server answers its assets (`/_bun/*`) itself, past any route, and refuses a `Host`
 * other than its own with a bare 403 that Seismic never sees. So the bundle runs on a server of its
 * own on loopback, and Seismic relays the page, its assets and its HMR socket to it: what reaches
 * the bundle always names its own host, and a host that is not allowed gets Seismic's answer.
 */
export class DevUi {
  private readonly allowed: ReadonlySet<string>;
  private readonly refused = new Set<string>();
  private server?: Bun.Server<undefined>;

  constructor(allowedHosts: readonly string[] = []) {
    this.allowed = new Set(allowedHosts.map((h) => hostname(h)));
  }

  /**
   * The bundle's server. Its `id` is its own: under `bun --hot` Bun matches a `Bun.serve` to the
   * server it replaces by `id`, and the one it makes up otherwise has this server taken for
   * Seismic's (whose page and assets it then answers) or Seismic's for this one.
   */
  private bundle(): Bun.Server<undefined> {
    return (this.server ??= Bun.serve({
      id: 'seismic-dev-ui',
      port: 0,
      hostname: '127.0.0.1',
      development: { hmr: true, console: true },
      routes: { '/': index },
      fetch: () => new Response('not found', { status: 404, headers: PLAIN }),
    }));
  }

  /** The routes the UI is served at, `pages` with the page and `/_bun/*` with what it loads. */
  routes(pages: readonly string[]): Record<string, UiRoute> {
    const page = (req: Request) => this.refusal(req, true) ?? this.relay(req, '/');
    return {
      ...Object.fromEntries(pages.map((p) => [p, page])),
      '/_bun/hmr': (req: Request, server: Upgrader) =>
        this.refusal(req) ?? (server.upgrade(req, { data: { hmr: true, queued: [] } }) ? undefined : new Response('WebSocket expected', { status: 400, headers: PLAIN })),
      '/_bun/*': (req: Request) => {
        const url = new URL(req.url);
        return this.refusal(req) ?? this.relay(req, url.pathname + url.search);
      },
    };
  }

  private relay(req: Request, path: string): Promise<Response> {
    const etag = req.headers.get('if-none-match');
    return fetch(new URL(path, this.bundle().url), { method: req.method, headers: etag ? { 'if-none-match': etag } : {} });
  }

  /** The host the page was opened at: a proxy's `X-Forwarded-Host`, else `Host` (both checked by `refusal` in access.ts). */
  private static host(req: Request): string {
    return hostname(req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '');
  }

  /** Why `req` gets no part of the development UI, as its answer (logged once per host); `null` when it may. */
  refusal(req: Request, page = false): Response | null {
    const host = DevUi.host(req);
    if (LOCAL_HOSTS.includes(host) || this.allowed.has(host)) return null;
    const message = `Seismic’s development UI is not served at ${host}`;
    const details = `Seismic runs with --dev, which serves its UI only to this machine and to the hosts named by --allowed-hosts. To open it at ${host}, start Seismic with --allowed-hosts ${host}.`;
    if (!this.refused.has(host)) {
      this.refused.add(host);
      console.error(`Seismic: the development UI is not served at ${host}. ${details}`);
    }
    if (!page) return new Response(`${message}.\n\n${details}\n`, { status: 403, headers: PLAIN });
    return new Response(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not served here · Seismic</title>` +
        `<style>:root{color-scheme:light dark;font:17px/1.45 -apple-system,system-ui,sans-serif}body{margin:0 auto;padding:12vh 24px;max-width:34rem}h1{font-size:1.3rem;margin:0 0 1rem}</style></head>` +
        `<body><h1>${escape(message)}</h1><p>${escape(details)}</p></body></html>`,
      { status: 403, headers: { ...HTML, 'cache-control': 'no-store' } },
    );
  }

  /** The socket a page opened at `/_bun/hmr`: connects it to the bundle's own. */
  open(ws: ServerWebSocket<HmrSocket>) {
    const bundle = this.bundle();
    const upstream = new WebSocket(new URL('/_bun/hmr', bundle.url.href.replace(/^http/, 'ws')), { headers: { origin: bundle.url.origin } } as unknown as string[]);
    upstream.binaryType = 'arraybuffer';
    upstream.onopen = () => {
      for (const m of ws.data.queued.splice(0)) upstream.send(m as string | BufferSource);
    };
    upstream.onmessage = (e) => ws.send(e.data as string | ArrayBuffer);
    upstream.onclose = () => ws.close();
    ws.data.upstream = upstream;
  }

  message(ws: ServerWebSocket<HmrSocket>, data: string | Buffer) {
    const upstream = ws.data.upstream;
    if (upstream?.readyState === WebSocket.OPEN) upstream.send(data as string | BufferSource);
    else ws.data.queued.push(data);
  }

  close(ws: ServerWebSocket<HmrSocket>) {
    ws.data.upstream?.close();
  }
}
