import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GitClient, GitError } from '../../clients/gitClient';
import { singleton } from '../../lib/singleton';
import { gitRepo } from '../helpers/testing';

let dir: string;
let repo: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'seismic-git-client-test-'));
  repo = gitRepo(join(dir, 'repo'));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

test('the client is one instance, built with no arguments', () => {
  expect(singleton(GitClient)).toBe(singleton(GitClient));
});

test('output is trimmed, and a failing command is a GitError naming it', async () => {
  const git = new GitClient();
  expect(await git.output(repo, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
  const failed = await git.output(repo, 'rev-parse', 'no-such-ref').catch((e) => e);
  expect(failed).toBeInstanceOf(GitError);
  expect(failed.message).toContain('git rev-parse no-such-ref');
});

test('outputOrNull is null where git fails, and run keeps the exit code', async () => {
  const git = new GitClient();
  expect(await git.outputOrNull(repo, 'rev-parse', 'no-such-ref')).toBeNull();
  expect(await git.outputOrNull(repo, 'rev-parse', 'HEAD')).toMatch(/^[0-9a-f]{40}$/);
  expect((await git.run(repo, ['rev-parse', 'no-such-ref'])).code).not.toBe(0);
});
