import { existsSync } from 'node:fs';
import { spawnOutput } from '../spawn';

export const GIT = gitBinary();

/** The git binary: on macOS the one `xcrun` finds, so the `/usr/bin/git` shim does not ask for the command line tools on a machine without them. */
function gitBinary(): string {
  if (process.platform !== 'darwin' || Bun.which('git') !== '/usr/bin/git') return 'git';
  const r = Bun.spawnSync(['xcrun', '--find', 'git'], { stderr: 'ignore' });
  const path = r.exitCode === 0 ? r.stdout.toString().trim() : '';
  return path && existsSync(path) ? path : 'git';
}

export interface GitResult {
  code: number;
  stdout: string;
  stderr: string;
}

export class GitError extends Error {
  constructor(args: string[], cwd: string, result: GitResult) {
    super(`git ${args.join(' ')} in ${cwd}: ${(result.stderr || result.stdout).trim() || `exit code ${result.code}`}`);
  }
}

/**
 * Git on this machine, without holding up the server while it runs. The one place that starts local
 * git for code that does not belong to a workstation (a workstation on another machine goes through
 * its host, see `workstations.ts`). Built with no arguments, so `singleton(GitClient)` gives the
 * one instance.
 */
export class GitClient {
  /** `git` in `cwd` with its exit code and output untrimmed: for commands whose exit code is an answer. */
  run(cwd: string, args: string[], env?: Record<string, string>): Promise<GitResult> {
    return spawnOutput([GIT, '-C', cwd, ...args], env ? { env: { ...process.env, ...env } } : {});
  }

  /** The trimmed output of `git` in `cwd`; a `GitError` where it fails. */
  async output(cwd: string, ...args: string[]): Promise<string> {
    const result = await this.run(cwd, args);
    if (result.code !== 0) throw new GitError(args, cwd, result);
    return result.stdout.trim();
  }

  /** `output`, or null where git fails (no repository there, a ref that does not exist). */
  async outputOrNull(cwd: string, ...args: string[]): Promise<string | null> {
    return this.output(cwd, ...args).catch(() => null);
  }
}
