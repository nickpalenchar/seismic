import { afterEach, describe, expect, test } from 'bun:test';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { artifact, identify, until } from '../helpers/testing';
import { board, dir, eachTest, main, manual, origin, runtime, setWorkers, setup, spaces, workers } from '../helpers/workerSupervisor';
import { branchName, git } from '../../workstations';
import { cardTalk } from '../../../ui/talk';
import { generic } from '../../../adapters/generic';
import { WorkerSupervisor } from '../../workerSupervisor/workerSupervisor';

eachTest();
afterEach(() => workers.shutdown());

/** Start from a prepared branch so these tests can exercise landing independently of clone startup. */
async function card(files: Record<string, string>, subject = 'Update checkout', source = main) {
  const clones = spaces.list();
  const cwd = clones.find((w) => !w.card_id)?.path ?? spaces.ensureClones(source, clones.length + 1).at(-1)!;
  const c = manual();
  identify(cwd);
  git(cwd, 'switch', '--quiet', '--create', branchName(c.title, c.id), 'origin/main');
  if (!spaces.retake(c.id, cwd)) throw new Error(`Could not assign ${cwd} to ${subject}`);
  await workers.start(c.id);
  const session = runtime.sessions.findLast((s) => s.spec.cwd === cwd && !s.closed);
  if (!session) throw new Error(`No worker session started in ${cwd} for ${subject}`);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(cwd, file, '..'), { recursive: true });
    writeFileSync(join(cwd, file), text);
  }
  const handOver = async () => {
    git(cwd, 'add', '.');
    git(cwd, 'commit', '--quiet', '-m', subject);
    await session.call('ready_for_review', { summary: subject, demo: artifact() });
    session.emit({ type: 'idle' });
  };
  return { ...c, cwd, session, handOver };
}

async function heldMerge(cwd: string) {
  const releases: (() => void)[] = [];
  const gate = Bun.serve({ port: 0, fetch: () => new Promise<Response>((r) => { releases.push(() => r(new Response('ok'))); }) });
  const hooks = join(cwd, '.git/hooks');
  mkdirSync(hooks, { recursive: true });
  git(cwd, 'config', 'core.hooksPath', hooks);
  const hook = join(hooks, 'post-merge');
  
  writeFileSync(hook, `#!/bin/sh\ncurl --max-time 15 -sf http://127.0.0.1:${gate.port}/ >/dev/null\n`, { mode: 0o755 });
  return {
    entered: () => until(() => releases.length > 0, 15000),
    release: () => releases.shift()!(),
    close: () => { for (const release of releases.splice(0)) release(); gate.stop(true); },
  };
}

describe('the visible landing queue', () => {
  test('a prepared clone can land when the startup fetch would fail', async () => {
    const cwd = spaces.list()[0]!.path;
    git(cwd, 'config', 'remote.origin.uploadpack', 'false');
    expect(() => git(cwd, 'fetch', '--quiet', 'origin')).toThrow();

    const a = await card({ 'a.ts': 'a' }, 'Land from a prepared clone');
    expect(a.cwd).toBe(cwd);
    await a.handOver();
    await workers.approve(a.id);
    expect(board.item(a.id)?.state).toBe('live');
    expect(git(main, 'log', '-1', '--format=%s')).toBe('Land from a prepared clone');
  });

  test('waiters move up and clear their positions after landing', async () => {
    const a = await card({ 'a.ts': 'a' }, 'First'); await a.handOver();
    const b = await card({ 'b.ts': 'b' }, 'Second'); await b.handOver();
    const c = await card({ 'c.ts': 'c' }, 'Third'); await c.handOver();
    const gate = await heldMerge(main);
    const first = workers.approve(a.id);
    const approvals = [first];
    try {
      await gate.entered();
      const second = workers.approve(b.id); approvals.push(second);
      await until(() => board.item(b.id)?.review?.landingPosition === 1);
      const third = workers.approve(c.id); approvals.push(third);
      await until(() => board.item(c.id)?.review?.landingPosition === 2);
      expect(board.item(a.id)?.review?.landingPosition).toBe(0);
      await expect(workers.approve(b.id)).rejects.toThrow('not ready');
      gate.release();
      await first;
      await gate.entered();
      await until(() => board.item(b.id)?.review?.landingPosition === 0);
      expect(board.item(c.id)?.review?.landingPosition).toBe(1);
      gate.release();
      await second;
      await until(() => board.item(c.id)?.review?.landingPosition === 0);
      await gate.entered();
      gate.release();
      await third;
      for (const x of [a, b, c]) {
        expect(board.item(x.id)?.state).toBe('live');
        expect(board.item(x.id)?.review?.landingPosition).toBeUndefined();
      }
      expect(git(main, 'log', '-3', '--format=%s').split('\n')).toEqual(['Third', 'Second', 'First']);
    } finally { gate.close(); await Promise.allSettled(approvals); }
  }, 30_000);

  test('stopping a queued card withdraws it before git runs and moves the next up', async () => {
    const a = await card({ 'a.ts': 'a' }); await a.handOver();
    const b = await card({ 'b.ts': 'b' }, 'Withdrawn'); await b.handOver();
    const c = await card({ 'c.ts': 'c' }); await c.handOver();
    const gate = await heldMerge(main);
    const first = workers.approve(a.id);
    const approvals = [first];
    try {
      await gate.entered();
      const second = workers.approve(b.id); approvals.push(second);
      await until(() => board.item(b.id)?.review?.landingPosition === 1);
      const third = workers.approve(c.id); approvals.push(third);
      await until(() => board.item(c.id)?.review?.landingPosition === 2);
      await workers.stop(b.id);
      await second;
      expect(board.item(b.id)?.review?.landingPosition).toBeUndefined();
      expect(board.item(c.id)?.review?.landingPosition).toBe(1);
      gate.release();
      await gate.entered();
      gate.release();
      await Promise.all([first, third]);
      expect(git(main, 'log', '--format=%s')).not.toContain('Withdrawn');
    } finally { gate.close(); await Promise.allSettled(approvals); }
  }, 30_000);
});

test('only overlapping workers hear a successful landing, on their next turn', async () => {
  const a = await card({ 'shared.ts': 'landed\n', 'docs/plan/guide.md': 'new docs' }, 'Make checkout faster');
  await a.handOver();
  const busy = await card({ 'shared.ts': 'busy\n' });
  const waiting = await card({ 'shared.ts': 'waiting\n' }); await waiting.handOver();
  const other = await card({ 'other.ts': 'independent' });
  const docs = await card({ 'docs/plan/guide.md': 'only docs' });
  const inboxes = [busy, waiting, other, docs].map((c) => c.session.inbox.length);
  await workers.approve(a.id);
  for (const [n, c] of [busy, waiting, other, docs].entries()) expect(c.session.inbox.length).toBe(inboxes[n]!);
  expect(board.events(busy.id).at(-1)?.text).toContain('shared.ts');
  expect(cardTalk(board.item(busy.id)!, board.events(busy.id)).shown.some((turn) => turn.e.text.includes('shared.ts'))).toBe(true);
  expect(board.events(waiting.id).at(-1)?.text).toContain('Make checkout faster');
  
  expect(await busy.session.call('report', { status: 'Still working' })).not.toContain('Landed commits');
  busy.session.emit({ type: 'idle' });
  expect(busy.session.inbox.length).toBe(inboxes[0]!);
  other.session.emit({ type: 'idle' });
  docs.session.emit({ type: 'idle' });
  for (const c of [busy, waiting, other, docs]) workers.message(c.id, 'Please continue.');
  for (const c of [busy, waiting]) {
    expect(c.session.inbox.at(-1)).toContain('Make checkout faster');
    expect(c.session.inbox.at(-1)).toContain('- shared.ts');
    expect(c.session.inbox.at(-1)).toContain('rebase now');
    expect(c.session.inbox.at(-1)).not.toContain('- docs/plan/guide.md');
  }
  for (const c of [other, docs]) expect(c.session.inbox.at(-1)).not.toContain('Landed commits');
});


test('a failed landing clears its place and emits no overlap notice', async () => {
  const a = await card({ 'shared.ts': 'first' }, 'Lands first'); await a.handOver();
  const b = await card({ 'shared.ts': 'conflicting' }, 'Cannot land'); await b.handOver();
  const c = await card({ 'c.ts': 'independent' }); await c.handOver();
  const gate = await heldMerge(main);
  const first = workers.approve(a.id);
  const approvals = [first];
  try {
    await gate.entered();
    const second = workers.approve(b.id); approvals.push(second);
    await until(() => board.item(b.id)?.review?.landingPosition === 1);
    const third = workers.approve(c.id); approvals.push(third);
    await until(() => board.item(c.id)?.review?.landingPosition === 2);
    gate.release();
    await first;
    await second;
    await until(() => board.item(c.id)?.review?.landingPosition === 0);
    await gate.entered();
    gate.release();
    await third;
    expect(board.item(b.id)?.state).toBe('working');
    expect(board.item(b.id)?.review?.landingPosition).toBeUndefined();
    expect(board.item(c.id)?.state).toBe('live');
    expect(board.events(a.id).some((e) => e.text.includes('Cannot land'))).toBe(false);
  } finally { gate.close(); await Promise.allSettled(approvals); }
}, 30_000);

test('a forge merge notifies overlapping workers using the merged commit', async () => {
  const a = await card({ 'shared.ts': 'merged' }, 'Merged change'); await a.handOver();
  const b = await card({ 'shared.ts': 'in progress' });
  const commit = git(a.cwd, 'rev-parse', 'HEAD');
  workers.merged(a.id, commit);
  await until(() => board.events(b.id).some((e) => e.text.includes('Merged change')));
  expect(board.row(b.id).unheard).toContain(commit.slice(0, 7));
});


test('a direct push notifies from the workstation even while the checkout stays behind', async () => {
  workers.shutdown();
  rmSync(dir, { recursive: true, force: true });
  setup({ ...generic, land: 'pr', direct: true, workstations: 'clones' }, true);
  const a = await card({ 'shared.ts': 'pushed' }, 'Push checkout directly', origin); await a.handOver();
  const b = await card({ 'shared.ts': 'in progress' }, 'Continue checkout work', origin);
  await workers.approve(a.id, { direct: true });
  expect(git(origin, 'log', '-1', '--format=%s')).toBe('Push checkout directly');
  expect(git(main, 'log', '-1', '--format=%s')).toBe('init');
  expect(board.row(b.id).unheard).toContain('Push checkout directly');
});


test('an overlap notice already being read survives replacing the workers at restart', async () => {
  const a = await card({ 'shared.ts': 'merged' }, 'Restart-safe merge'); await a.handOver();
  const b = await card({ 'shared.ts': 'in progress' });
  b.session.emit({ type: 'session', id: 'overlapping-session' });
  const changedFiles = spaces.changedFiles.bind(spaces);
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  let reading = false;
  spaces.changedFiles = async (id, ...args) => {
    if (id === b.id) { reading = true; await gate; }
    return changedFiles(id, ...args);
  };
  workers.merged(a.id, git(a.cwd, 'rev-parse', 'HEAD'));
  await until(() => reading);
  expect(workers.busyCards()).toContain(a.id);
  workers.shutdown();
  setWorkers(new WorkerSupervisor({ board, runtime, workstations: spaces, adapter: { ...generic, land: 'main', workstations: 'clones' } }));
  release();
  await until(() => !!board.row(b.id).unheard);
  workers.message(b.id, 'Please continue after the restart.');
  expect(runtime.last.inbox.at(-1)).toContain('Restart-safe merge');
});
