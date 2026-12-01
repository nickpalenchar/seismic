import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_GITIGNORE, previewGitSetup, setUpGit, withoutGit } from '../gitSetup';
import { gitRepo } from './helpers/testing';
import { git } from '../workstations';

let dir: string;
let folder: string;
let globalConfig: string | undefined;

/** git's global configuration for the test, as the setup assistant's step for name and e-mail leaves it. */
function globalGit(text: string) {
  writeFileSync(join(dir, 'gitconfig'), text);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'seismic-git-setup-test-'));
  globalConfig = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = join(dir, 'gitconfig');
  globalGit('[user]\n\tname = Ada Lovelace\n\temail = ada@example.com\n');
  
  folder = join(dir, 'shop');
  for (const [file, text] of Object.entries({
    'node_modules/left-pad/index.js': 'module.exports = 1;\n',
    '.env': 'TOKEN=secret\n',
    'src/app.ts': 'export {};\n',
    'README.md': '# Shop\n',
  })) {
    mkdirSync(join(folder, file, '..'), { recursive: true });
    writeFileSync(join(folder, file), text);
  }
  writeFileSync(join(folder, 'data.bin'), Buffer.alloc(2_000_000));
});
afterEach(() => {
  if (globalConfig === undefined) delete process.env.GIT_CONFIG_GLOBAL;
  else process.env.GIT_CONFIG_GLOBAL = globalConfig;
  rmSync(dir, { recursive: true, force: true });
});

describe('setting up git in a folder', () => {
  test('the preview shows what goes in and what stays out, and changes nothing', async () => {
    const before = readdirSync(folder).sort();
    const p = await previewGitSetup(folder);
    expect(p).toMatchObject({ path: folder, branch: 'main', gitignore: DEFAULT_GITIGNORE, files: 4 });
    expect(p.entries.map((e) => e.path)).toEqual(['src/', '.gitignore', 'data.bin', 'README.md']);
    expect(p.entries[0]).toMatchObject({ dir: true, files: 1 });
    expect(p.large).toEqual([{ path: 'data.bin', bytes: 2_000_000 }]);
    expect(p.ignored).toEqual(['.env', 'node_modules/']);
    expect(readdirSync(folder).sort()).toEqual(before);
  });

  test('the first commit holds every file not ignored, without node_modules and .env', async () => {
    expect(await setUpGit(folder)).toEqual({ branch: 'main' });
    expect(git(folder, 'ls-tree', '-r', '--name-only', 'HEAD').split('\n')).toEqual(['.gitignore', 'README.md', 'data.bin', 'src/app.ts']);
    expect(git(folder, 'symbolic-ref', '--short', 'HEAD')).toBe('main');
    expect(git(folder, 'log', '-1', '--format=%an <%ae>')).toBe('Ada Lovelace <ada@example.com>');
    expect(git(folder, 'status', '--porcelain')).toBe('');
    expect(await withoutGit(folder)).toBe(false);
  });

  test("starts on git's init.defaultBranch, and keeps the folder's own .gitignore", async () => {
    globalGit('[user]\n\tname = Ada\n\temail = ada@example.com\n[init]\n\tdefaultBranch = trunk\n');
    writeFileSync(join(folder, '.gitignore'), 'node_modules/\n');
    const p = await previewGitSetup(folder);
    expect(p.branch).toBe('trunk');
    expect(p.gitignore).toBeUndefined();
    expect(p.ignored).toEqual(['node_modules/']);
    await setUpGit(folder);
    expect(readFileSync(join(folder, '.gitignore'), 'utf8')).toBe('node_modules/\n');
    expect(git(folder, 'ls-tree', '-r', '--name-only', 'trunk')).toContain('.env');
  });

  test('without a name and e-mail for commits nothing happens', async () => {
    globalGit('');
    await expect(setUpGit(folder)).rejects.toMatchObject({ code: 'noIdentity' });
    expect(existsSync(join(folder, '.git'))).toBe(false);
    expect(existsSync(join(folder, '.gitignore'))).toBe(false);
  });

  test('only in a folder without git', async () => {
    const repo = gitRepo(join(dir, 'repo'));
    expect(await withoutGit(repo)).toBe(false);
    expect(await withoutGit(join(dir, 'nirgends'))).toBe(false);
    await expect(previewGitSetup(repo)).rejects.toMatchObject({ code: 'invalid' });
    await expect(setUpGit(join(dir, 'nirgends'))).rejects.toMatchObject({ code: 'invalid' });
  });
});
