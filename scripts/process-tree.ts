/** Whether any process is left in process group `group`. */
export function groupAlive(group: number): boolean {
  try { process.kill(-group, 0); return true; }
  catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
/** Waits up to `ms` for `done`, checking every 100 ms. */
export async function waitFor(done: () => boolean, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (!done() && Date.now() < deadline) await Bun.sleep(100);
  return done();
}
/** Every process now: its parent, its group, and its start time, which tells it from a later process given the same pid. */
function processTable(): { pid: number; ppid: number; pgid: number; started: string }[] {
  return Bun.spawnSync(['ps', '-axo', 'pid=,ppid=,pgid=,lstart='], { stdout: 'pipe', stderr: 'ignore' }).stdout.toString().split('\n').flatMap((line) => {
    const [pid, ppid, pgid, ...started] = line.trim().split(/\s+/);
    return pid && started.length && Number(pid) !== process.pid ? [{ pid: Number(pid), ppid: Number(ppid), pgid: Number(pgid), started: started.join(' ') }] : [];
  });
}
/** Adds to `known` (pid to start time) the members of `group` and, transitively, every child of a known process, so descendants in process groups of their own (worker commands, say) stay found, also once their parent has died; returns the known processes still running. */
export function addTree(group: number, known: Map<number, string>): number[] {
  const table = processTable();
  const byPid = new Map(table.map((row) => [row.pid, row]));
  const running = (pid: number, started: string) => known.get(pid) === started;
  for (const row of table) if (row.pgid === group && !known.has(row.pid)) known.set(row.pid, row.started);
  for (let grew = true; grew;) {
    grew = false;
    for (const row of table) {
      const parent = byPid.get(row.ppid);
      if (!known.has(row.pid) && parent && running(parent.pid, parent.started)) { known.set(row.pid, row.started); grew = true; }
    }
  }
  return table.filter((row) => running(row.pid, row.started)).map((row) => row.pid);
}
/** Ends process group `group` with every descendant in `known` or found now, also those in groups of their own: SIGTERM with SIGCONT for a suspended process, then SIGKILL. */
export async function endTree(group: number, what: string, known = new Map<number, string>()) {
  const living = () => addTree(group, known);
  const send = (signals: NodeJS.Signals[]) => { for (const pid of living()) for (const signal of signals) { try { process.kill(pid, signal); } catch {} } };
  if (!living().length) return;
  send(['SIGTERM', 'SIGCONT']);
  if (await waitFor(() => !living().length, 10_000)) return;
  send(['SIGKILL']);
  if (!await waitFor(() => !living().length, 2_000)) throw new Error(`${what} processes ${living().join(', ')} did not stop`);
}
