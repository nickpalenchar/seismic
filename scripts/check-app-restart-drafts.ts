

















import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { messageOf } from '../src/core/text';
import { ownerHeaders } from '../src/server/owner';
import { appLease, bad, check, createScratch, endCheckApps, exited, expect, expectEqual, failed, initScratchRepo, refuseRunningProgram, request, requireAppProgram, serverReady, startChecked, until } from './check-harness';

const args = process.argv.slice(2);
const keep = args.includes('--keep');
const programArg = args.find((a) => !a.startsWith('--'));
if (!programArg) {
  console.error("usage: bun scripts/check-app-restart-drafts.ts <the app's program> [--keep]");
  process.exit(2);
}
const program = resolve(programArg);
requireAppProgram(program);
refuseRunningProgram(program);
const ROOT = resolve(import.meta.dir, '..');

const { dir, prepare } = createScratch('restart-drafts', 'seismic-restart-drafts-check-', keep);
const home = join(dir, 'home');
prepare(() => {
  const repo = join(dir, 'lab');
  initScratchRepo(repo);
  mkdirSync(home);
  writeFileSync(join(home, 'projects.json'), JSON.stringify([{ name: 'Lab', repos: [{ path: repo }] }]));
  writeFileSync(join(home, 'settings.json'), JSON.stringify({ developerMode: true, attachRunningServers: true }));
});

const free = () => {
  const s = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response() });
  const port = s.port!;
  s.stop(true);
  return port;
};


type Report = { page: string; handedOver?: boolean; draft: string | null; view: string | null };
type Handover = { token: string; entries: [string, string][] };
type Gate = { captured?: Handover; response: ReturnType<typeof Promise.withResolvers<boolean>> };
let gate: Gate | undefined;
const armGate = (): Gate => (gate = { response: Promise.withResolvers<boolean>() });
const reports: Report[] = [];
type Command = { id: number; js: string };
const todo = new Map<string, Command>();
const done = new Map<number, { ok: boolean; value?: unknown; error?: string }>();
const MODULE = `
const base = new URL('.', import.meta.url);
const post = (path, body) => fetch(new URL(path, base), { method: 'POST', body: JSON.stringify(body) });
if (location.protocol === 'http:' && location.hostname === '127.0.0.1') {
  if (!document.getElementById('viewport')) await new Promise((ready) => {
    const observer = new MutationObserver(() => {
      if (document.getElementById('viewport')) { observer.disconnect(); ready(); }
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  const page = crypto.randomUUID();
  await post('result', { page, handedOver: window.seismicApp?.handedOver,
    draft: sessionStorage.getItem('seismic-drafts-check'), view: sessionStorage.getItem('check-view') });
  for (;;) {
    const next = await fetch(new URL('todo?page=' + page, base)).then((r) => r.json());
    if (!next) continue;
    const result = await Promise.resolve().then(() => (0, eval)(next.js)).then((value) => ({ ok: true, value }), (e) => ({ ok: false, error: String(e) }));
    await post('done', { id: next.id, ...result });
  }
}
`;
const harness = prepare(() => Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(req) {
    const cors = { 'access-control-allow-origin': '*' };
    const { pathname: path, searchParams } = new URL(req.url);
    if (path === '/handover-gate' && req.method === 'POST') {
      const pending = gate;
      if (!pending) return new Response(null, { status: 200 });
      pending.captured = await req.json();
      if (keep) console.log('Held the relaunched webview handover response');
      const deliver = await pending.response.promise;
      return new Response(null, { status: deliver ? 200 : 204 });
    }
    if (path === '/check.js') return new Response(MODULE, { headers: { ...cors, 'content-type': 'text/javascript' } });
    if (path === '/todo') {
      const page = searchParams.get('page') ?? '';
      const next = await until('the next page command', 2_000, () => todo.get(page), 50).catch(() => null);
      if (next) todo.delete(page);
      return Response.json(next, { headers: cors });
    }
    if (req.method === 'POST' && path === '/result') reports.push(JSON.parse(await req.text()));
    if (req.method === 'POST' && path === '/done') {
      const d = JSON.parse(await req.text());
      done.set(d.id, d);
    }
    return new Response(null, { status: 204, headers: cors });
  },
}));
let n = 0;
const run = async (js: string, action = js) => {
  const id = ++n;
  const page = reports.at(-1)!.page;
  todo.set(page, { id, js });
  const command = `webview command #${id} on page ${page} (${action})`;
  const d = await until(`${command} to report to ${new URL('done', harness.url)}`, 15_000, () => done.get(id)).catch(error => {
    const detail = todo.get(page)?.id === id
      ? `The page never collected the queued command from ${new URL('todo', harness.url)}.`
      : 'The page collected the command but sent no result.';
    throw new Error(`${messageOf(error)}. ${detail}`, { cause: error });
  });
  done.delete(id);
  expect(d.ok, `${command} failed: ${d.error ?? 'no error returned'}`);
  return d.value;
};
const report = (after: number, what: string) =>
  until(`${what} to report its mounted canvas to ${new URL('result', harness.url)}`, 60_000, () => reports.length > after && reports.at(-1));
const field = "document.querySelector('#ksheet textarea')";
const writeDraft = (draft: string) => run(`(() => {
  const field = ${field};
  if (!field) throw new Error('the Seismic editor is missing');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, ${JSON.stringify(draft)});
  field.dispatchEvent(new Event('input', { bubbles: true }));
  return JSON.parse(sessionStorage.getItem('seismic-drafts-lab')).seismic.text;
})()`, 'write the editor draft');


const port = prepare(free);
const local = `http://127.0.0.1:${port}`;
const lease = prepare(() => appLease(dir));
const leasePidFile = lease.pidFile;
const rebuildTrigger = join(home, 'check-queue-rebuild');


const preload = join(dir, 'gate.js');
prepare(() => writeFileSync(preload, `
const serve = Bun.serve;
Bun.serve = (options) => {
  const route = options.routes?.['/api/v1/desktop-app/handover'];
  if (route) {
    options.idleTimeout = 120;
    const get = route.GET;
    route.GET = async (req, server) => {
      const response = await get(req, server);
      if (!response.ok || req.headers.has('x-seismic-check-probe')) return response;
      const gate = await fetch(${JSON.stringify(new URL('handover-gate', harness.url).href)}, {
        method: 'POST', body: await response.clone().text(),
      });
      return gate.status === 204 ? new Response(null, { status: 204 }) : response;
    };
  }
  return serve(options);
};
`));
const env: Record<string, string> = {
  ...(Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(SEISMIC|OBEYA)_SUPERVISED$/.test(k))) as Record<string, string>),
  SEISMIC_HOME: home,
  SEISMIC_APP_CHECK: `${harness.url.href}check.js`,
  SEISMIC_APP_CHECK_LEASE: lease.file,
  SEISMIC_APP_CHECK_EARLY: '1',
  SEISMIC_PORT: String(prepare(free)),
  
  SEISMIC_CHECKOUT: ROOT,
};
const projectsUrl = `${local}/api/v1/projects`;
const handoverUrl = `${local}/api/v1/desktop-app/handover`;
const handover = async (): Promise<Handover | null> => {
  const response = await request(handoverUrl, {
    headers: { ...ownerHeaders(home), 'x-seismic-check-probe': '1' },
    signal: AbortSignal.timeout(1_000),
  });
  try {
    return await response.json();
  } catch (error) {
    throw new Error(`GET ${handoverUrl} returned HTTP ${response.status} but could not read handover JSON: ${messageOf(error)}`, { cause: error });
  }
};
let terminal: ReturnType<typeof Bun.spawn> | undefined;
let app: ReturnType<typeof Bun.spawn> | undefined;

function leasePid() {
  const value = readFileSync(leasePidFile, 'utf8').trim();
  const pid = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(pid) || pid < 1) {
    throw new Error(`Invalid app PID in ${leasePidFile}: ${JSON.stringify(value)}`);
  }
  return pid;
}

/** Starts the shell again as a new build of it does, beside the terminal's server, with a draft and view state typed into the page. */
async function relaunch(draft: string) {
  await run(`sessionStorage.setItem('seismic-drafts-check', ${JSON.stringify(draft)}); sessionStorage.setItem('check-view', 'open'); true`, 'seed draft and view state before relaunch');
  const previousPid = leasePid();
  const resultUrl = new URL('result', harness.url);
  const before = reports.length;
  writeFileSync(rebuildTrigger, '');
  const page = await until(`the app relaunch from PID ${previousPid} at ${local}`, 60_000, () => {
    if (existsSync(rebuildTrigger)) throw new Error(`App PID ${previousPid} did not consume the rebuild trigger at ${rebuildTrigger}`);
    const replacementPid = leasePid();
    if (replacementPid === previousPid) {
      const exit = app?.pid === previousPid && app.exitCode !== null ? ` (old app exit code ${app.exitCode})` : '';
      throw new Error(`Rebuild trigger was consumed, but no replacement PID was written to ${leasePidFile}${exit}`);
    }
    const reported = reports.length > before && reports.at(-1);
    if (reported) return reported;
    try {
      process.kill(replacementPid, 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') {
        throw new Error(`Replacement app PID ${replacementPid} reached setup and exited before its webview reported to ${resultUrl}`);
      }
      if ((error as NodeJS.ErrnoException).code !== 'EPERM') throw error;
    }
    throw new Error(`Replacement app PID ${replacementPid} reached setup, but its webview did not report a mounted canvas to ${resultUrl}`);
  });
  expectEqual('relaunched page window.seismicApp.handedOver', page.handedOver, true);
  return page;
}

try {
  const server = startChecked(`terminal server (GET ${projectsUrl})`, [
    process.execPath, '--preload', preload, join(ROOT, 'src', 'server', 'main.ts'), '--dev', '--idle-workers', '--port', String(port),
  ], env, keep ? undefined : join(dir, 'terminal.stderr'));
  terminal = server.child;
  await server.ready(serverReady(projectsUrl, ownerHeaders(home), 60_000));
  
  
  writeFileSync(join(home, 'app-windows.json'), JSON.stringify({ at: Date.now(), windows: [{
    host: 'local', x: 40, y: 40, width: 900, height: 700, visible: false, next: '/',
  }] }));
  const desktop = startChecked(`desktop app ${program} (local server ${local})`, [program], env, keep ? undefined : join(dir, 'app.stderr'));
  app = desktop.child;
  const first = await desktop.ready(report(0, 'the initial webview'));
  expect(first.page, `initial canvas report has no page identifier: ${JSON.stringify(first)}`);
  expect(existsSync(leasePidFile), `Debug app build did not write ${leasePidFile}. Build the debug app from this checkout to enable scratch-run cleanup.`);
  expectEqual(`debug app cleanup lease PID from ${leasePidFile}`, leasePid(), app.pid);

  await check('a relaunch beside a terminal server restores the draft and view state, and frees the server copy', async () => {
    const page = await relaunch('Unsent note before the first restart');
    expectEqual('restored session draft', page.draft, 'Unsent note before the first restart');
    expectEqual('restored view state', page.view, 'open');
    await until(`GET ${handoverUrl} to return null after the draft was restored`, 5_000, async () => {
      expect(await handover() === null, 'server still has a pending handover copy');
      return true;
    }, 100);
  });

  await check('the canvas opens with the shell draft while its handover GET is held, then keeps it without the server copy', async () => {
    const draft = 'Unsent note before the second restart';
    await run("document.querySelector('#talk-docked button').click()");
    await until('the Seismic editor to open', 15_000, async () => await run(`!!${field}`), 100);
    expectEqual('starting draft saved in session storage', await writeDraft(draft), draft);
    const pending = armGate();
    try {
      await relaunch(draft);
      if (!pending.captured) throw new Error(`the relaunched webview made no captured GET ${handoverUrl}`);
      expectEqual('draft in the held server handover', new Map(pending.captured.entries).get('seismic-drafts-check'), draft);
      await until('the native draft to show before delivery', 15_000, async () => {
        expectEqual('native draft in the editor before handover delivery', await run(`${field}?.value`), draft);
        return true;
      }, 100);
      pending.response.resolve(false);
      expectEqual('editor draft after the server withheld its copy', await run(`${field}?.value`), draft);
      const copy = await handover();
      expect(copy?.token === pending.captured.token, `GET ${handoverUrl} ${copy ? 'returned a different copy' : 'returned no copy'}. Expected the undelivered copy to remain pending.`);
    } finally {
      pending.response.resolve(false);
      gate = undefined;
    }
  });

  await check('a server-only draft and the open sheet return after startup, and the next edit is saved', async () => {
    const draft = 'A draft recovered from the terminal server';
    const draftKey = 'seismic-drafts-lab';
    const viewKey = 'seismic-kept-lab';
    await run(`(() => {
      const snapshot = window.seismicSnapshotSession;
      window.seismicSnapshotSession = () => snapshot().filter(([key]) => !${JSON.stringify([draftKey, viewKey])}.includes(key));
      const fetch = window.fetch;
      window.fetch = (url, init) => {
        if (url !== '/api/v1/desktop-app/handover' || init?.method !== 'POST') return fetch(url, init);
        const body = JSON.parse(init.body);
        const entries = new Map(body.entries);
        entries.set(${JSON.stringify(draftKey)}, JSON.stringify({ seismic: { text: ${JSON.stringify(draft)}, images: [] } }));
        entries.set(${JSON.stringify(viewKey)}, JSON.stringify({ at: Date.now(), sheet: 'koordinator', scroll: [], drafts: [] }));
        return fetch(url, { ...init, body: JSON.stringify({ ...body, entries: [...entries] }) });
      };
    })()`, 'put the recovery draft and view state in server handover only');
    const pending = armGate();
    try {
      await relaunch('Native draft carried alongside server-only state');
      if (!pending.captured) throw new Error(`the relaunched webview made no captured GET ${handoverUrl}`);
      expect(new Map(pending.captured.entries).has(draftKey), `held handover is missing the recovery draft key ${draftKey}`);
      expect(await run(`!${field} && sessionStorage.getItem(${JSON.stringify(draftKey)}) === null`), 'the recovery draft or its sheet was present before delivery');
      pending.response.resolve(true);
      await until('the reopened sheet to show the recovered draft', 15_000, async () => {
        expectEqual('editor text after handover delivery', await run(`${field}?.value`), draft);
        return true;
      }, 100);
      const edited = draft + ' and edited after recovery';
      expectEqual('recovered draft saved after the next edit', await writeDraft(edited), edited);
      await until(`GET ${handoverUrl} to return null after the recovery draft was delivered`, 5_000, async () => {
      expect(await handover() === null, 'server still has a pending handover copy');
        return true;
      }, 100);
    } finally {
      pending.response.resolve(false);
      gate = undefined;
    }
  });
} catch (error) {
  bad('restart-drafts check could not run', messageOf(error));
} finally {
  try {
    await endCheckApps({ lease, program, home, child: app, ms: 20_000 });
  } catch (error) {
    bad('restart-drafts cleanup ended the app instances of this run', messageOf(error));
  }
  if (terminal) {
    terminal.kill();
    await exited(terminal, 5_000);
  }
  harness.stop(true);
  if (!keep) rmSync(dir, { recursive: true, force: true });
  else console.log(`kept: ${dir}`);
}
process.exit(failed ? 1 : 0);
