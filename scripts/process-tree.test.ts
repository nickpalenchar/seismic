import { expect, test } from 'bun:test';
import { addTree, endTree } from './process-tree';

const running = (pid: number) => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

test('ends descendants in groups of their own, also after their parent died', async () => {
  const parent = Bun.spawn(['perl', '-e', 'if (!fork) { setpgrp(0, 0); exec "sleep", "60" } if (!fork) { kill "STOP", $$; exec "sleep", "60" } sleep 60'], { detached: true, stdout: 'ignore' });
  await Bun.sleep(300);
  const known = new Map<number, string>();
  const tree = addTree(parent.pid, known);
  expect(tree.length).toBeGreaterThanOrEqual(3);
  process.kill(parent.pid, 'SIGKILL');
  await parent.exited;
  await endTree(parent.pid, 'test', known);
  for (const pid of tree) expect(running(pid)).toBe(false);
}, 20_000);

test('kills a group leader that ignores SIGTERM', async () => {
  const leader = Bun.spawn(['perl', '-e', '$SIG{TERM} = "IGNORE"; sleep 60'], { detached: true, stdout: 'ignore' });
  await Bun.sleep(200);
  await endTree(leader.pid, 'test');
  expect(await leader.exited).not.toBe(0);
  expect(running(leader.pid)).toBe(false);
}, 20_000);
