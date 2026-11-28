import { afterEach, beforeEach, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serverDir } from './helpers/paths';
import { answersWithoutKey, claim, INSTANCE_FILE, recorded, release, restarting, running, takenOver } from '../instance';
import { ownerHeaders } from '../owner';
import { gitRepo, until } from './helpers/testing';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'seismic-instance-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const entry = (pid: number, port: number) => ({ pid, port, url: `http://127.0.0.1:${port}`, version: '0.1.0' });

test('the Mac replacement startup probe carries no owner credential and requires a Seismic response', async () => {
  let response = () => new Response('unrelated listener');
  const requests: Request[] = [];
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch(req) { requests.push(req); return response(); } });
  try {
    expect(await answersWithoutKey(server.url.href)).toBe(false);
    response = () => Response.json({ code: 'notOwner' }, { status: 401 });
    expect(await answersWithoutKey(server.url.href)).toBe(true);
    response = () => Response.json([], { headers: { 'x-seismic': 'projects' } });
    expect(await answersWithoutKey(server.url.href)).toBe(true);
    expect(requests).toHaveLength(3);
    expect(requests.every((req) => !req.headers.has('x-seismic-key') && !req.headers.has('cookie'))).toBe(true);
  } finally {
    server.stop(true);
  }
});

test('an entry is given up only by the process that wrote it', () => {
  claim(dir, entry(4242, 4417));
  expect(recorded(dir)).toEqual(entry(4242, 4417));
  release(dir, 1);
  expect(recorded(dir)?.pid).toBe(4242);
  release(dir, 4242);
  expect(recorded(dir)).toBeNull();
});

test('an Seismic that ended for the app to take it over leaves its entry marked, which runs on no more', async () => {
  claim(dir, { ...entry(4242, 4417), app: true });
  takenOver(dir, 1);
  expect(recorded(dir)?.takenOver).toBeUndefined();
  takenOver(dir, 4242);
  expect(recorded(dir)).toEqual({ ...entry(4242, 4417), app: true, takenOver: true });
  
  expect(await running(dir, process.pid, 100)).toBeNull();
});

test('runs: a live process whose URL answers; not a dead one, not this one, nor a live one that stays silent', async () => {
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => Response.json([]) });
  const other = Bun.spawn(['sleep', '30']);
  try {
    claim(dir, entry(other.pid, server.port!));
    expect(await running(dir)).toMatchObject({ pid: other.pid });
    
    expect(await running(dir, other.pid)).toBeNull();
    server.stop(true);
    
    expect(await running(dir, process.pid, 300)).toBeNull();
    other.kill();
    await other.exited;
    claim(dir, entry(other.pid, server.port!));
    expect(await running(dir)).toBeNull();
  } finally {
    server.stop(true);
    other.kill();
  }
});

test('an Seismic starting again is waited for past the grace, until its server answers', async () => {
  const other = Bun.spawn(['sleep', '30']);
  let server: ReturnType<typeof Bun.serve> | undefined;
  try {
    claim(dir, entry(other.pid, 1));
    restarting(dir, 1);
    
    expect(recorded(dir)?.restarting).toBeUndefined();
    restarting(dir, other.pid);
    expect(recorded(dir)?.restarting).toBe(true);
    const found = running(dir, process.pid, 100, 5000);
    await Bun.sleep(400);
    
    server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => Response.json([]) });
    claim(dir, entry(other.pid, server.port!));
    expect(await found).toMatchObject({ pid: other.pid, port: server.port });
    
    server.stop(true);
    restarting(dir, other.pid);
    expect(await running(dir, process.pid, 100, 300)).toBeNull();
  } finally {
    server?.stop(true);
    other.kill();
  }
});

test('a second Seismic on the same home ends and says where the first runs; the first stops over HTTP and gives up its entry', async () => {
  const repo = gitRepo(join(dir, 'repo'));
  const home = join(dir, 'home');
  const env = { ...process.env, SEISMIC_HOME: home, SEISMIC_SUPERVISED: '', OBEYA_HOME: undefined, OBEYA_SUPERVISED: undefined };
  const main = join(serverDir, 'main.ts');
  const first = Bun.spawn([process.execPath, main, repo, '--port', '0', '--idle-workers'], { env, stdout: 'pipe', stderr: 'pipe' });
  try {
    await until(() => recorded(home), 20_000);
    const i = recorded(home)!;
    
    expect(i.pid).toBe(first.pid);
    
    expect((await fetch(`${i.url}/api/projects`)).status).toBe(401);
    expect((await fetch(`${i.url}/api/projects`, { headers: ownerHeaders(home) })).ok).toBe(true);

    const second = Bun.spawn([process.execPath, main, repo, '--port', '0'], { env, stdout: 'pipe', stderr: 'pipe' });
    expect(await second.exited).toBe(1);
    const said = await new Response(second.stderr).text();
    expect(said).toContain(`already runs on ${home}, at ${i.url}`);
    
    const link = said.match(/Open it signed in: (\S+)/)![1]!;
    const signed = await fetch(link, { redirect: 'manual' });
    expect(signed.status).toBe(200);
    expect(signed.headers.get('set-cookie')).toContain('HttpOnly; SameSite=Strict');

    expect(await (await fetch(`${i.url}/api/stop`, { method: 'POST', headers: ownerHeaders(home) })).json()).toEqual({ stopping: true });
    expect(await first.exited).toBe(0);
    expect(existsSync(join(home, INSTANCE_FILE))).toBe(false);
  } finally {
    first.kill('SIGKILL');
  }
}, 30_000);
