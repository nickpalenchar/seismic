


import { type Subprocess } from 'bun';
import { accessSync, constants, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { messageOf } from '../src/core/text';


export let failed = 0;

export const ok = (what: string, detail = '') => console.log(`✓ ${what}${detail ? `: ${detail}` : ''}`);

export const bad = (what: string, detail: string) => {
  failed++;
  console.error(`✗ ${what}: ${detail}`);
};

/** Runs one check and prints its line, with what it returned and how long it took; true when it passed. */
export const check = async (what: string, fn: () => Promise<string | void> | string | void) => {
  const started = performance.now();
  try {
    const detail = await fn();
    ok(what, [detail, `${((performance.now() - started) / 1000).toFixed(1)} s`].filter(Boolean).join(', '));
    return true;
  } catch (e) {
    bad(what, messageOf(e));
    return false;
  }
};

export const expect = (cond: unknown, why: string) => {
  if (!cond) throw new Error(why);
};

export const expectEqual = (what: string, actual: unknown, expected: unknown) =>
  expect(actual === expected, `${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual) ?? String(actual)}`);

export function createScratch(check: string, prefix: string, keep: boolean) {
  let dir: string | undefined;
  const prepare = <T>(setup: () => T): T => {
    try {
      return setup();
    } catch (error) {
      bad(`${check} scratch setup failed`, messageOf(error));
      if (dir && keep) console.log(`kept: ${dir}`);
      else if (dir) {
        try {
          rmSync(dir, { recursive: true, force: true });
        } catch (cleanupError) {
          console.error(`Could not remove scratch directory ${dir}: ${messageOf(cleanupError)}`);
        }
      }
      process.exit(1);
    }
  };
  dir = prepare(() => mkdtempSync(join(tmpdir(), prefix)));
  return { dir, prepare };
}

export function initScratchRepo(repo: string) {
  mkdirSync(repo);
  const git = (() => {
    try {
      return Bun.spawnSync(['git', 'init', '-q', repo]);
    } catch (error) {
      throw new Error(`Could not run git init for ${repo}: ${messageOf(error)}`, { cause: error });
    }
  })();
  expect(git.exitCode === 0, `git init failed for ${repo} (exit ${git.exitCode}): ${git.stderr.toString().trim()}`);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const within = async <T>(what: string, ms: number, promise: Promise<T>) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Timed out after ${ms / 1000} s waiting for ${what}`)), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
};

/** What `fn` returns once it is truthy, asked every `every` ms; throws after `ms`. */
export async function until<T>(what: string, ms: number, fn: () => T | undefined | null | false | Promise<T | undefined | null | false>, every = 500): Promise<T> {
  const deadline = Date.now() + ms;
  let lastError = '';
  for (;;) {
    const v = await Promise.resolve()
      .then(fn)
      .catch(error => {
        lastError = messageOf(error);
        return undefined;
      });
    if (v) return v;
    if (Date.now() >= deadline) {
      throw new Error(`Timed out after ${ms / 1000} s waiting for ${what}${lastError ? `. Last probe error: ${lastError}` : ''}`);
    }
    await sleep(every);
  }
}

export function requireAppProgram(program: string) {
  try {
    expect(statSync(program).isFile(), 'expected an executable file inside the build or installed app');
    accessSync(program, constants.X_OK);
  } catch (error) {
    const problem = (error as NodeJS.ErrnoException).code === 'ENOENT'
      ? 'App build artifact missing'
      : 'App build artifact is not executable';
    console.error(`${problem} at ${program}: ${messageOf(error)}. Build or install the desktop app and pass its executable path.`);
    process.exit(1);
  }
}

export async function request(url: string, init: RequestInit = {}) {
  const method = init.method ?? 'GET';
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    throw new Error(`${method} ${url} failed: ${messageOf(error)}`, { cause: error });
  }
  expect(response.ok, `${method} ${url} returned HTTP ${response.status} ${response.statusText}`.trimEnd());
  return response;
}

export const serverReady = (url: string, headers: HeadersInit, ms: number) =>
  until(`GET ${url} to return a successful response`, ms, () =>
    request(url, { headers, signal: AbortSignal.timeout(1_000) }));

/** Capture startup stderr for the failure message, or show it live when keeping the run. */
export function startChecked(what: string, command: string[], env: Record<string, string>, stderrPath?: string) {
  const child = (() => {
    try {
      return Bun.spawn(command, { env, stdout: 'ignore', stderr: stderrPath ? Bun.file(stderrPath) : 'inherit' });
    } catch (error) {
      throw new Error(`Could not start ${what} with ${command[0]}: ${messageOf(error)}`, { cause: error });
    }
  })();
  return {
    child,
    async ready<T>(probe: Promise<T>) {
      try {
        return await Promise.race([
          probe,
          child.exited.then(code => {
            throw new Error(`exited before readiness (code ${code}${child.signalCode ? `, signal ${child.signalCode}` : ''})`);
          }),
        ]);
      } catch (error) {
        const stderr = stderrPath ? await Bun.file(stderrPath).text().catch(() => '') : '';
        throw new Error(`${what}: ${messageOf(error)}${stderr.trim() ? `\nProcess stderr:\n${stderr.trim().slice(-4000)}` : ''}`, { cause: error });
      }
    },
  };
}

/** The process's exit code once it ended, null when it did not within `ms`. */
export const exited = (p: Subprocess, ms: number) => Promise.race([p.exited, sleep(ms).then(() => null)]);

/** The executable each running process was started from, by pid; the whole path, with no arguments. */
function executables(): Map<number, string> {
  const found = new Map<number, string>();
  if (process.platform === 'linux') {
    for (const entry of readdirSync('/proc')) {
      if (!/^\d+$/.test(entry)) continue;
      try {
        found.set(Number(entry), readlinkSync(`/proc/${entry}/exe`));
      } catch {}
    }
    return found;
  }
  const listing = process.platform === 'win32'
    ? Bun.spawnSync(['powershell', '-NoProfile', '-Command', 'Get-Process | Where-Object Path | ForEach-Object { "$($_.Id) $($_.Path)" }'])
    : Bun.spawnSync(['ps', '-A', '-o', 'pid=', '-o', 'comm=']);
  expect(listing.exitCode === 0, `listing processes failed (exit ${listing.exitCode}): ${listing.stderr.toString().trim()}`);
  for (const line of listing.stdout.toString().split(/\r?\n/)) {
    const [, pid, path] = line.trim().match(/^(\d+)\s+(.+)$/) ?? [];
    if (pid && path) found.set(Number(pid), path);
  }
  return found;
}

/** The pids of the running processes started from `program` itself (by its path or its real path), not this one. */
export function programInstances(program: string): number[] {
  const paths = new Set([program, realpathSync(program)]);
  return [...executables()].flatMap(([pid, path]) => paths.has(path) && pid !== process.pid ? [pid] : []);
}

/** Exits when `program` runs already: its single-instance guard would hand this run's start to that instance. */
export function refuseRunningProgram(program: string) {
  const running = programInstances(program);
  if (!running.length) return;
  console.error(`${program} is already running (pid ${running.join(', ')}), and its single-instance guard would take this run's start. Quit it before running the check.`);
  process.exit(1);
}

/** Whether the process `pid` runs with `SEISMIC_HOME` set to `home`; known on Linux only. */
function runsInHome(pid: number, home: string) {
  if (process.platform !== 'linux') return false;
  try {
    return readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').includes(`SEISMIC_HOME=${home}`);
  } catch {
    return false;
  }
}

/**
 * Where a check's debug app keeps its lease (`SEISMIC_APP_CHECK_LEASE`): each instance writes its pid
 * beside it at setup and exits once the file is gone, and one that starts after that exits at once.
 * So a relaunch the app has queued (on macOS through `open -n`, once the old process has ended) ends
 * by itself too, with no other launch of the same program touched.
 */
export function appLease(dir: string) {
  const file = join(dir, 'app-lease');
  writeFileSync(file, '');
  return { file, pidFile: `${file}.pid` };
}

/** When the process `pid` started, in ms to the second (what `ps` and Windows tell alike); null when it does not run. */
function startOf(pid: number): number | null {
  const listing = process.platform === 'win32'
    ? Bun.spawnSync(['powershell', '-NoProfile', '-Command', `(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).StartTime.ToUniversalTime().ToString('o')`])
    : Bun.spawnSync(['ps', '-o', 'lstart=', '-p', String(pid)], { env: { ...process.env, LC_ALL: 'C' } });
  const started = Date.parse(listing.stdout.toString().trim());
  return Number.isNaN(started) ? null : Math.floor(started / 1000) * 1000;
}

/**
 * Ends the app instances of one check run: removes its lease, waits for every instance it started to
 * exit, and signals only those that do not within `ms`. Its instances are the spawned `child` while it
 * is not reaped, each process that wrote the lease's pid file after it had started, and on Linux,
 * where a release build ignores the lease, each process of `program` running in the run's own `home`.
 * Each is known by pid and start time from then on, so a later process given the same pid is never
 * taken for it. It waits for a quiet spell besides, so a relaunch still queued when the lease went
 * has started and left too. Throws when one is still running at the end.
 */
export async function endCheckApps({ lease, program, home, child, ms }: {
  lease: ReturnType<typeof appLease>;
  program: string;
  home: string;
  child?: Subprocess;
  ms: number;
}) {
  rmSync(lease.file, { force: true });
  const known = new Map<number, number>();
  const recorded = () => {
    try {
      const pid = Number(readFileSync(lease.pidFile, 'utf8').trim());
      return Number.isSafeInteger(pid) && pid > 0 ? { pid, at: statSync(lease.pidFile).mtimeMs } : null;
    } catch {
      return null;
    }
  };
  const living = () => {
    const wrote = recorded();
    return programInstances(program).filter((pid) => {
      const started = startOf(pid);
      if (started === null) return false;
      if (known.has(pid)) return known.get(pid) === started;
      const ours = (child?.pid === pid && child.exitCode === null && child.signalCode === null) ||
        (wrote?.pid === pid && started <= wrote.at) || runsInHome(pid, home);
      if (ours) known.set(pid, started);
      return ours;
    });
  };
  const QUIET = 3_000;
  const deadline = Date.now() + ms;
  let quietSince = Date.now();
  while (Date.now() < deadline) {
    if (living().length) quietSince = Date.now();
    else if (Date.now() - quietSince >= QUIET) return;
    await sleep(200);
  }
  const signal = (how: NodeJS.Signals) => {
    for (const pid of living()) {
      try {
        process.kill(pid, how);
      } catch {}
    }
  };
  signal('SIGTERM');
  for (let n = 0; n < 25 && living().length; n++) await sleep(200);
  if (!living().length) return;
  signal('SIGKILL');
  await sleep(500);
  const stuck = living();
  expect(!stuck.length, `${program} processes ${stuck.join(', ')} of this run did not stop`);
}

