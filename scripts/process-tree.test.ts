import { expect, test } from 'bun:test';
import { ProcessTree, type Row } from './process-tree';

const row = (pid: number, ppid: number, pgid: number, started = `start of ${pid}`): Row => ({ pid, ppid, pgid, started });
const fake = (...tables: Row[][]) => {
  let at = 0;
  return () => tables[Math.min(at++, tables.length - 1)]!;
};
const pids = (rows: Row[]) => rows.map((r) => r.pid).sort((a, b) => a - b);

test('takes in group members and descendants in groups of their own, also once orphaned', () => {
  const tree = new ProcessTree(100, fake(
    [row(100, 1, 100)],
    [row(100, 1, 100), row(101, 100, 100), row(102, 101, 102)],
    [row(102, 1, 102), row(103, 102, 102)],
  ));
  expect(pids(tree.refresh())).toEqual([100, 101, 102]);
  expect(pids(tree.refresh())).toEqual([102, 103]);
});

test('a group number counts no more once its last known member is gone', () => {
  const tree = new ProcessTree(100, fake(
    [row(100, 1, 100)],
    [row(100, 1, 100), row(101, 100, 101)],
    [row(101, 1, 101)],
    [row(101, 1, 101), row(200, 1, 100), row(201, 200, 100)],
  ));
  expect(pids(tree.refresh())).toEqual([100, 101]);
  expect(pids(tree.refresh())).toEqual([101]);
  expect(pids(tree.refresh())).toEqual([101]);
});

test('a later process given a known pid is not taken for it', () => {
  const tree = new ProcessTree(100, fake(
    [row(100, 1, 100)],
    [row(100, 1, 100), row(101, 100, 101)],
    [row(100, 1, 100), row(101, 1, 101, 'a later start')],
  ));
  expect(pids(tree.refresh())).toEqual([100, 101]);
  expect(pids(tree.refresh())).toEqual([100]);
  expect(tree.runs(101)).toBe(false);
});

const running = (pid: number) => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

test.skipIf(process.platform === 'win32')('ends descendants in groups of their own, also after their parent died', async () => {
  const parent = Bun.spawn(['perl', '-e', 'if (!fork) { setpgrp(0, 0); exec "sleep", "60" } if (!fork) { kill "STOP", $$; exec "sleep", "60" } sleep 60'], { detached: true, stdout: 'ignore' });
  const tree = new ProcessTree(parent.pid);
  try {
    let seen: Row[] = [];
    for (let i = 0; i < 50 && seen.length < 3; i++) { await Bun.sleep(100); seen = tree.refresh(); }
    expect(seen.length).toBe(3);
    process.kill(parent.pid, 'SIGKILL');
    await parent.exited;
    await tree.end('test');
    for (const { pid } of seen) expect(running(pid)).toBe(false);
  } finally {
    await tree.end('test').catch(() => {});
  }
}, 20_000);

test.skipIf(process.platform === 'win32')('kills a group leader that ignores SIGTERM', async () => {
  const leader = Bun.spawn(['perl', '-e', '$SIG{TERM} = "IGNORE"; sleep 60'], { detached: true, stdout: 'ignore' });
  const tree = new ProcessTree(leader.pid);
  await Bun.sleep(200);
  await tree.end('test');
  expect(await leader.exited).not.toBe(0);
  expect(running(leader.pid)).toBe(false);
}, 20_000);
