import { afterAll, expect, spyOn, test } from 'bun:test';
import { DevUi, type HmrSocket } from '../devUi';

const dev = new DevUi(['seismic.example.dev']);
const server = Bun.serve<HmrSocket>({
  port: 0,
  hostname: '127.0.0.1',
  development: true,
  routes: dev.routes(['/', '/p/*']),
  websocket: { open: (ws) => dev.open(ws), message: (ws, m) => dev.message(ws, m), close: (ws) => dev.close(ws) },
});
afterAll(() => server.stop(true));
const get = (path: string, host: string) => fetch(new URL(path, server.url), { headers: { host } });

test('this machine and an allowed host get the development page and what it loads; Bun sees only its own host', async () => {
  for (const host of [`127.0.0.1:${server.port}`, 'seismic.example.dev', 'SEISMIC.example.dev:443']) {
    const page = await get('/p/example', host);
    expect(page.status).toBe(200);
    const html = await page.text();
    const assets = [...html.matchAll(/(?:src|href)="(\/_bun\/[^"]+)"/g)].map((m) => m[1]!);
    expect(assets.length).toBeGreaterThan(0);
    for (const asset of assets) expect((await get(asset, host)).status).toBe(200);
  }
});

test('a proxy’s X-Forwarded-Host names the host', async () => {
  const page = await fetch(new URL('/', server.url), { headers: { host: `127.0.0.1:${server.port}`, 'x-forwarded-host': 'elsewhere.example.dev' } });
  expect(page.status).toBe(403);
});

test('another host gets a 403 that says why, logged once per host', async () => {
  const logged = spyOn(console, 'error').mockImplementation(() => {});
  try {
    const page = await get('/', 'other.example.dev');
    expect(page.status).toBe(403);
    expect(page.headers.get('content-type')).toContain('text/html');
    const html = await page.text();
    expect(html).toContain('Seismic’s development UI is not served at other.example.dev');
    expect(html).toContain('--allowed-hosts other.example.dev');
    const asset = await get('/_bun/asset/anything.css', 'other.example.dev');
    expect(asset.status).toBe(403);
    expect(await asset.text()).toStartWith('Seismic’s development UI is not served at other.example.dev.');
    expect(logged.mock.calls.filter(([line]) => String(line).includes('other.example.dev'))).toHaveLength(1);
  } finally {
    logged.mockRestore();
  }
});

test('an allowed host’s HMR socket reaches the bundle’s own', async () => {
  await get('/', 'seismic.example.dev');
  const ws = new WebSocket(new URL('/_bun/hmr', server.url.href.replace(/^http/, 'ws')), { headers: { host: 'seismic.example.dev', origin: 'https://seismic.example.dev' } } as unknown as string[]);
  ws.binaryType = 'arraybuffer';
  const first = await new Promise<ArrayBuffer>((resolve, reject) => {
    ws.onmessage = (e) => resolve(e.data as ArrayBuffer);
    ws.onclose = () => reject(new Error('closed before a message'));
    setTimeout(() => reject(new Error('no message')), 5000);
  });
  ws.close();
  expect(first.byteLength).toBeGreaterThan(0);
});
