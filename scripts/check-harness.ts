


import { type Subprocess } from 'bun';
import { accessSync, constants, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync } from 'node:fs';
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

/**
 * The pids of every running process of `program`: the one a check spawned, and those the app started
 * again by itself (a relaunch through `open -n` on macOS, a Tauri restart elsewhere), which are no
 * child of the check. A process lists the path it was started by, which may or may not run through a
 * symlink (`/var` on macOS), so both that path and the real one match.
 */
export function programInstances(program: string): number[] {
  const own = (pid: number) => pid > 0 && pid !== process.pid;
  if (process.platform === 'win32') {
    const quoted = program.replaceAll("'", "''");
    const listing = Bun.spawnSync(['powershell', '-NoProfile', '-Command',
      `Get-Process | Where-Object { $_.Path -eq '${quoted}' } | ForEach-Object { $_.Id }`]);
    expect(listing.exitCode === 0, `Get-Process failed (exit ${listing.exitCode}): ${listing.stderr.toString().trim()}`);
    return listing.stdout.toString().split(/\s+/).map(Number).filter(own);
  }
  const paths = [...new Set([program, realpathSync(program)])];
  const listing = Bun.spawnSync(['ps', '-A', '-o', 'pid=', '-o', 'command=']);
  expect(listing.exitCode === 0, `ps failed (exit ${listing.exitCode}): ${listing.stderr.toString().trim()}`);
  return listing.stdout.toString().split('\n').flatMap((line) => {
    const [, pid, command = ''] = line.trim().match(/^(\d+)\s+(.*)$/) ?? [];
    return paths.some((path) => command === path || command.startsWith(`${path} `)) ? [Number(pid)].filter(own) : [];
  });
}

/** Ends every running process of `program`: SIGTERM, then SIGKILL for those still running after `ms`. */
export async function endProgramInstances(program: string, ms: number) {
  const signal = (pids: number[], how: NodeJS.Signals) => {
    for (const pid of pids) {
      try {
        process.kill(pid, how);
      } catch {}
    }
  };
  signal(programInstances(program), 'SIGTERM');
  const deadline = Date.now() + ms;
  while (programInstances(program).length && Date.now() < deadline) await sleep(200);
  const left = programInstances(program);
  if (!left.length) return;
  signal(left, 'SIGKILL');
  await sleep(500);
  const stuck = programInstances(program);
  expect(!stuck.length, `${program} processes ${stuck.join(', ')} did not stop`);
}
