import { spawnSync } from 'node:child_process';
import { GIT } from '../../clients/gitClient';

const known = new Map<string, string>();

/**
 * What `git` says in `cwd` of where the checkout is (`rev-parse --show-toplevel`, `--git-path
 * info/exclude`, `--is-inside-work-tree`): facts that hold as long as the directory is a checkout,
 * so each is asked once. Starting an agent is synchronous, and a process started there holds up the
 * whole server. A failed answer (no checkout there yet) is not kept; null.
 */
export function checkoutFact(cwd: string, ...args: string[]): string | null {
  const key = JSON.stringify([cwd, args]);
  const seen = known.get(key);
  if (seen !== undefined) return seen;
  const r = spawnSync(GIT, ['-C', cwd, ...args], { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) return null;
  const answer = r.stdout.trim();
  known.set(key, answer);
  return answer;
}
