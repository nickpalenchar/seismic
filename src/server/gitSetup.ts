





import { access, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type GitSetupPreview, LARGE_FILE } from '../core/types';
import { BadRequest } from './board';
import { GIT } from './workstations';


export const DEFAULT_GITIGNORE = `# Build output
dist/
build/
out/
target/
*.log

# Dependencies
node_modules/
.venv/
venv/
__pycache__/
vendor/

# Secrets
.env*
!.env.example
*.pem
*.key
*.p12
*.pfx
id_rsa*
id_ed25519*

# The system's own
.DS_Store
Thumbs.db
`;


const run = async (args: string[], cwd?: string) => {
  const process_ = Bun.spawn([GIT, ...args], { cwd, env: process.env, stdout: 'pipe', stderr: 'pipe' });
  const [out, err, exitCode] = await Promise.all([new Response(process_.stdout).text(), new Response(process_.stderr).text(), process_.exited]);
  return { ok: exitCode === 0, out, err: err.trim() };
};

const exists = (path: string) => access(path).then(() => true, () => false);

/** Whether the path is a folder in which git finds no repository. */
export async function withoutGit(path: string): Promise<boolean> {
  try {
    if (!(await stat(path)).isDirectory()) return false;
  } catch {
    return false;
  }
  return !(await run(['-C', path, 'rev-parse', '--git-dir'])).ok;
}

const needsFolder = async (path: string) => {
  if (!(await withoutGit(path))) throw new BadRequest('invalid', `${path} is no folder without a git repository`);
};

/** The branch a new repository starts on: git's `init.defaultBranch`, else `main`. */
export async function initialBranch(): Promise<string> {
  return (await run(['config', '--get', 'init.defaultBranch'])).out.trim() || 'main';
}

/** What the first commit of the folder would hold, and what stays out; changes nothing in the folder. */
export async function previewGitSetup(path: string): Promise<GitSetupPreview> {
  await needsFolder(path);
  const own = await exists(join(path, '.gitignore'));
  const scratch = await mkdtemp(join(tmpdir(), 'seismic-git-setup-'));
  try {
    const gitDir = join(scratch, 'git');
    if (!(await run(['init', '--quiet', '--bare', gitDir])).ok) throw new Error(`git init in ${scratch} failed`);
    const exclude = join(scratch, 'gitignore');
    await writeFile(exclude, own ? '' : DEFAULT_GITIGNORE);
    const list = async (...more: string[]) => {
      const r = await run([`--git-dir=${gitDir}`, `--work-tree=${path}`, 'ls-files', '-z', '--others', '--exclude-standard', `--exclude-from=${exclude}`, ...more], path);
      if (!r.ok) throw new Error(`git ls-files in ${path}: ${r.err}`);
      return r.out.split('\0').filter(Boolean);
    };
    const files = await Promise.all((await list()).map(async (f) => ({ path: f, bytes: await size(join(path, f)) })));
    
    if (!own) files.push({ path: '.gitignore', bytes: Buffer.byteLength(DEFAULT_GITIGNORE) });
    const entries = new Map<string, { path: string; dir: boolean; files: number; bytes: number }>();
    for (const f of files) {
      const [top, ...rest] = f.path.split('/');
      const e = entries.get(top!) ?? { path: rest.length ? `${top}/` : top!, dir: rest.length > 0, files: 0, bytes: 0 };
      e.files++;
      e.bytes += f.bytes;
      entries.set(top!, e);
    }
    return {
      path,
      branch: await initialBranch(),
      ...(own ? {} : { gitignore: DEFAULT_GITIGNORE }),
      files: files.length,
      bytes: files.reduce((n, f) => n + f.bytes, 0),
      entries: [...entries.values()].sort((a, b) => Number(b.dir) - Number(a.dir) || a.path.localeCompare(b.path)),
      large: files.filter((f) => f.bytes >= LARGE_FILE).sort((a, b) => b.bytes - a.bytes),
      ignored: (await list('--ignored', '--directory')).sort(),
    };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

async function size(file: string): Promise<number> {
  try {
    return (await stat(file)).size;
  } catch {
    return 0;
  }
}

/**
 * Makes the folder a repository with its first commit: on git's `init.defaultBranch` (else
 * `main`), with the default `.gitignore` where it has none, every file not ignored, under git's
 * name and e-mail. Undone where the commit fails, so the folder is as it was.
 */
export async function setUpGit(path: string): Promise<{ branch: string }> {
  await needsFolder(path);
  const name = (await run(['config', '--get', 'user.name'])).out.trim();
  const email = (await run(['config', '--get', 'user.email'])).out.trim();
  if (!name || !email) throw new BadRequest('noIdentity', "git has no name and e-mail for commits (user.name, user.email)");
  const branch = await initialBranch();
  const gitignore = join(path, '.gitignore');
  const wrote = !(await exists(gitignore));
  if (wrote) await writeFile(gitignore, DEFAULT_GITIGNORE);
  const steps = [
    ['init', '--quiet', `--initial-branch=${branch}`],
    ['add', '--all'],
    ['commit', '--quiet', '--allow-empty', '-m', 'First commit'],
  ];
  for (const step of steps) {
    const r = await run(['-C', path, ...step]);
    if (r.ok) continue;
    await rm(join(path, '.git'), { recursive: true, force: true });
    if (wrote) await rm(gitignore, { force: true });
    throw new BadRequest('gitSetup', `git ${step[0]} in ${path}: ${r.err}`);
  }
  console.log(`Seismic: set up git in ${path} on ${branch}`);
  return { branch };
}
