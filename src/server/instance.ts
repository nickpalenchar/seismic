



import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { validateHeaderValue } from 'node:http';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { seismicEnv } from '../core/env';
import { KEY_HEADER, ownerHeaders, ownerKey } from './owner';


export interface Instance {
  
  pid: number;
  port: number;
  url: string;
  version: string;
  
  restarting?: boolean;
  
  app?: boolean;
  
  takenOver?: boolean;
}

export const INSTANCE_FILE = 'server.json';

/** Writes that this Seismic answers in `home`. */
export function claim(home: string, instance: Instance) {
  const file = join(home, INSTANCE_FILE);
  
  writeFileSync(`${file}.tmp`, `${JSON.stringify(instance, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}

/**
 * Marks the entry of the supervisor `pid` while its server starts again, which can take a while
 * (new dependencies are installed first): a start meanwhile waits for it instead of serving the
 * home beside it.
 */
export function restarting(home: string, pid: number) {
  const i = recorded(home);
  if (i?.pid === pid) claim(home, { ...i, restarting: true });
}

/** Marks the entry of `pid`, which ends now, as ended for the app to take over (`takenOver`). */
export function takenOver(home: string, pid: number) {
  const i = recorded(home);
  if (i?.pid === pid) claim(home, { ...i, takenOver: true });
}


export const RESTART_GRACE_MS = 90_000;

/** Removes the entry, if it is still the one process `pid` wrote. */
export function release(home: string, pid: number) {
  if (recorded(home)?.pid === pid) rmSync(join(home, INSTANCE_FILE), { force: true });
}

/** The entry in `home`, whether or not that Seismic still runs. */
export function recorded(home: string): Instance | null {
  try {
    const i = JSON.parse(readFileSync(join(home, INSTANCE_FILE), 'utf8')) as Instance;
    return typeof i.pid === 'number' && typeof i.url === 'string' ? i : null;
  } catch {
    return null;
  }
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
};

const answers = async ({ url }: Instance, home: string) => {
  try {
    return (await fetch(`${url}/api/v1/projects`, { headers: ownerHeaders(home), signal: AbortSignal.timeout(1000) })).ok;
  } catch {
    return false;
  }
};

async function inspect(command: string, ...args: string[]) {
  const child = Bun.spawn([command, ...args], { stdout: 'pipe', stderr: 'ignore', timeout: 500 });
  const output = await new Response(child.stdout).text();
  return await child.exited === 0 ? output : '';
}

/** All owners of the established socket, in the server-to-client direction. */
function socketOwners(output: string, peer: string): number[] {
  let pid = 0;
  const owners: number[] = [];
  for (const line of output.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    if (line === `n${peer}` && pid > 0) owners.push(pid);
  }
  return owners;
}

/** Verify the Mac desktop's startup probe on the very connection that carries the key.
 * A generic sign-in refusal identifies Seismic, but cannot identify the home it serves.
 * Socket errors can arrive while the system utilities are still checking the peer. */
export async function answersFromRecordedProcess({ port, pid }: Instance, home: string) {
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !Number.isSafeInteger(pid) || pid < 1) return false;
  const socket = createConnection({ host: '127.0.0.1', port });
  socket.on('error', () => {});
  socket.setTimeout(1000, () => socket.destroy(new Error('instance probe timed out')));
  try {
    await once(socket, 'connect');
    const peer = `127.0.0.1:${port}->127.0.0.1:${socket.localPort}`;
    const deadline = Date.now() + 500;
    let owners: number[];
    do {
      owners = socketOwners(await inspect('/usr/sbin/lsof', '-nP', '-a', `-iTCP:${port}`, '-sTCP:ESTABLISHED', '-Fpn'), peer);
      if (owners.length || socket.destroyed) break;
      await Bun.sleep(25);
    } while (Date.now() < deadline);
    if (!owners.length) return false;
    for (const owner of new Set(owners)) {
      if (owner !== pid && Number(await inspect('/bin/ps', '-o', 'ppid=', '-p', String(owner))) !== pid) return false;
    }
    if (socket.destroyed) return false;
    const key = ownerKey(home);
    validateHeaderValue(KEY_HEADER, key);
    socket.write(`GET /api/projects HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n${KEY_HEADER}: ${key}\r\nConnection: close\r\n\r\n`);
    let head = '';
    for await (const chunk of socket) {
      head += chunk.toString('latin1').slice(0, 16 - head.length);
      if (head.length >= 13) return /^HTTP\/1\.[01] 200 /.test(head);
    }
  } catch {
    return false;
  } finally {
    socket.destroy();
  }
  return false;
}

/**
 * The Seismic that runs on `home`, if one does: its process is alive and its URL answers. A process
 * that is alive but does not answer may be restarting, so it is given `graceMs` to come back
 * (`restartGraceMs` when its entry says so); one that stays silent is another program that got
 * the pid, and the entry is stale.
 */
export async function running(home: string, self = process.pid, graceMs = 5000, restartGraceMs = RESTART_GRACE_MS): Promise<Instance | null> {
  const probe = process.platform === 'darwin' && seismicEnv('FROM_APP') === '1' ? answersFromRecordedProcess : answers;
  const first = recorded(home);
  if (!first || first.pid === self || !alive(first.pid)) return null;
  const start = Date.now();
  for (;;) {
    
    const i = recorded(home);
    if (!i || i.pid !== first.pid || !alive(i.pid)) return null;
    if (await probe(i, home)) return i;
    if (Date.now() - start > (i.restarting ? restartGraceMs : graceMs)) return null;
    await new Promise((r) => setTimeout(r, 250));
  }
}
