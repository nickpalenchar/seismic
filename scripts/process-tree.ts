/** Waits up to `ms` for `done`, checking every 100 ms. */
export async function waitFor(done: () => boolean, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (!done() && Date.now() < deadline) await Bun.sleep(100);
  return done();
}

export type Row = { pid: number; ppid: number; pgid: number; started: string };

/** Every process now: its parent, its group, and its start time, which tells it from a later process given the same pid. */
function processTable(): Row[] {
  const listing = Bun.spawnSync(['ps', '-axo', 'pid=,ppid=,pgid=,lstart='], { stdout: 'pipe', stderr: 'pipe' });
  if (listing.exitCode !== 0) throw new Error(`ps failed (exit ${listing.exitCode}): ${listing.stderr.toString().trim()}`);
  return listing.stdout.toString().split('\n').flatMap((line) => {
    const [pid, ppid, pgid, ...started] = line.trim().split(/\s+/);
    return pid && started.length && Number(pid) !== process.pid ? [{ pid: Number(pid), ppid: Number(ppid), pgid: Number(pgid), started: started.join(' ') }] : [];
  });
}

/**
 * A process group started by a script, with every descendant it has had, also those in process groups of their own
 * (worker commands, say) and those whose parent has died. Each process is known by pid and start time, so a later
 * process given the same pid is never taken for it. The group's number counts only while a known member is still in
 * it: once the last one is gone, the number may be given to an unrelated group, and new members of it are not taken.
 * Create it right after spawning the group's leader, and refresh it while the group runs.
 */
export class ProcessTree {
  private readonly known = new Map<number, string>();
  private groupOpen = true;

  constructor(readonly group: number, private readonly list: () => Row[] = processTable) {
    const leader = list().find((row) => row.pid === group);
    if (leader) this.known.set(leader.pid, leader.started);
    else this.groupOpen = false;
  }

  /** Takes in the group's new members and the children of known processes; returns the known processes still running. */
  refresh(): Row[] {
    const table = this.list();
    const byPid = new Map(table.map((row) => [row.pid, row]));
    const running = (row: Row) => this.known.get(row.pid) === row.started;
    if (this.groupOpen) {
      const members = table.filter((row) => row.pgid === this.group);
      if (members.some(running)) for (const row of members) this.known.set(row.pid, row.started);
      else this.groupOpen = false;
    }
    for (let grew = true; grew;) {
      grew = false;
      for (const row of table) {
        const parent = byPid.get(row.ppid);
        if (!running(row) && parent && running(parent)) { this.known.set(row.pid, row.started); grew = true; }
      }
    }
    return table.filter(running);
  }

  /** Whether `pid` is a known process that is still running. */
  runs(pid: number): boolean {
    return this.refresh().some((row) => row.pid === pid);
  }

  /** Ends every known process still running and any found now: SIGTERM with SIGCONT for a suspended process, then SIGKILL. */
  async end(what: string) {
    const living = () => this.refresh();
    const send = (signals: NodeJS.Signals[]) => {
      for (const { pid } of living()) for (const signal of signals) { try { process.kill(pid, signal); } catch {} }
    };
    if (!living().length) return;
    send(['SIGTERM', 'SIGCONT']);
    if (await waitFor(() => !living().length, 10_000)) return;
    send(['SIGKILL']);
    if (!await waitFor(() => !living().length, 2_000)) throw new Error(`${what} processes ${living().map((row) => row.pid).join(', ')} did not stop`);
  }
}
