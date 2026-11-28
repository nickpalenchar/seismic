



import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ownerHeaders } from './owner';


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

const answers = async (url: string, home: string) => {
  try {
    return (await fetch(`${url}/api/projects`, { headers: ownerHeaders(home), signal: AbortSignal.timeout(1000) })).ok;
  } catch {
    return false;
  }
};

/** The Mac desktop verifies the peer itself before using the owner key. Its child only checks
 * whether a server already answers, and can recognize Seismic's sign-in requirement without a key. */
export async function answersWithoutKey(url: string) {
  try {
    const res = await fetch(new URL('/api/projects', url), { redirect: 'error', signal: AbortSignal.timeout(1000) });
    if (res.ok) return res.headers.get('x-seismic') === 'projects';
    return res.status === 401 && (await res.json() as { code?: string }).code === 'notOwner';
  } catch {
    return false;
  }
}

/**
 * The Seismic that runs on `home`, if one does: its process is alive and its URL answers. A process
 * that is alive but does not answer may be restarting, so it is given `graceMs` to come back
 * (`restartGraceMs` when its entry says so); one that stays silent is another program that got
 * the pid, and the entry is stale.
 */
export async function running(home: string, self = process.pid, graceMs = 5000, restartGraceMs = RESTART_GRACE_MS, probe = answers): Promise<Instance | null> {
  const first = recorded(home);
  if (!first || first.pid === self || !alive(first.pid)) return null;
  const start = Date.now();
  for (;;) {
    
    const i = recorded(home);
    if (!i || i.pid !== first.pid || !alive(i.pid)) return null;
    if (await probe(i.url, home)) return i;
    if (Date.now() - start > (i.restarting ? restartGraceMs : graceMs)) return null;
    await new Promise((r) => setTimeout(r, 250));
  }
}
