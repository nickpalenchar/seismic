










import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import sdk from '../../node_modules/@anthropic-ai/claude-agent-sdk/package.json';
import { DOCUMENT } from '../core/files';
import type { ClaudeLoginView } from '../core/login';
import { blocksSaving, CLONES, firstProjectHarness, HARNESSES, HARNESS_SECTION, type Harness, type FirstProject, type MachineItem, type MachineJob, type MachineSection, type MachineSectionId, type MachineView, type SetupFolder, type SetupRepoCheck, type GitSetupPreview } from '../core/types';
import { expandHome, readDemoSettings } from '../../plugin/skills/demo/lib/settings.ts';
import { checkSetup, type LinuxFamily, linuxFamily, output } from '../../plugin/skills/demo/lib/setup.ts';
import { installVoice } from '../../plugin/skills/demo/lib/voices.ts';
import { BadRequest } from './board';
import { Forbidden } from './forbidden';
import type { ProjectRuntime } from './project';
import type { Config } from './config';
import { previewGitSetup, setUpGit, withoutGit } from './gitSetup';
import { saveClaudeToken } from './hosts';
import { repoInfoAsync } from './repo';
import { COMPILED } from './resources';
import { agentSetting, agentsAsNow, configuredHarnesses, saveFirstHarnesses, saveHarnesses } from './settings';
import { claudeExecutable, sdkClaude } from './llms/harnesses/claude';
import { connectedHarnesses, type HarnessCheck } from './llms/harnesses';
import { installedAgy } from './llms/harnesses/agy';
import { installedCodex } from './llms/harnesses/codex';
import { extendPath, freshPath, which } from './path';
import type { VoiceSetup } from './voiceSetup';

type Env = Record<string, string | undefined>;


export const CHECKED_CLAUDE: string = sdk.claudeCodeVersion;


const INSTALLERS = {
  claude: { unix: 'curl -fsSL https://claude.ai/install.sh | bash', win: 'irm https://claude.ai/install.ps1 | iex', url: 'https://code.claude.com/docs/en/setup' },
  agy: { unix: 'curl -fsSL https://antigravity.google/cli/install.sh | bash', win: 'irm https://antigravity.google/cli/install.ps1 | iex', url: 'https://antigravity.google/docs/cli' },
  uv: { unix: 'curl -LsSf https://astral.sh/uv/install.sh | sh', win: 'irm https://astral.sh/uv/install.ps1 | iex', url: 'https://docs.astral.sh/uv/getting-started/installation/' },
};

/** How to install what the needed parts and pull requests need, on this platform. */
export function machineHint(id: 'claude' | 'agy' | 'uv' | 'git' | 'gh', platform: string, family: LinuxFamily, brew: boolean): NonNullable<MachineItem['install']> {
  const win = platform === 'win32';
  if (id === 'claude' || id === 'agy' || id === 'uv') {
    const i = INSTALLERS[id];
    return { commands: [win ? i.win : i.unix], url: i.url };
  }
  const packages = { git: { winget: 'Git.Git', pacman: 'git', url: 'https://git-scm.com/downloads' }, gh: { winget: 'GitHub.cli', pacman: 'github-cli', url: 'https://cli.github.com' } }[id];
  const command =
    platform === 'darwin'
      ? 
        brew || id === 'gh'
        ? `brew install ${id}`
        : 'xcode-select --install'
      : win
        ? `winget install --id ${packages.winget} -e`
        : family === 'apt'
          ? `sudo apt install ${id}`
          : family === 'dnf'
            ? `sudo dnf install ${id}`
            : family === 'pacman'
              ? `sudo pacman -S ${packages.pacman}`
              : null;
  return { commands: command ? [command] : [], url: packages.url };
}






const CODEX_URL = 'https://developers.openai.com/codex/cli';
const CODEX_RELEASES = 'https://github.com/openai/codex/releases';
export const codexHint = (platform: string, brew: boolean): NonNullable<MachineItem['install']> =>
  platform === 'win32' ? { commands: [], url: CODEX_RELEASES } : { commands: [brew ? 'brew install --cask codex' : 'npm install -g @openai/codex'], url: CODEX_URL };

const AXE_INSTALL = 'brew install cameroncooke/axe/axe';
const AXE_URL = 'https://github.com/cameroncooke/AXe';

/** How Seismic runs an install command at a click; `null` where it needs a password, or a program that is not there. */
export function runnable(command: string, env: Env, platform: string = process.platform): string[] | null {
  if (/^curl -\S+ https:\/\/\S+ \| (ba)?sh$/.test(command)) return platform === 'win32' ? null : ['sh', '-c', command];
  if (command.startsWith('irm ')) return platform === 'win32' ? ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command] : null;
  const [program, ...args] = command.split(' ');
  const at = which(program!, env);
  if (!at) return null;
  if (program === 'brew') return [at, ...args];
  if (program === 'winget') return [at, ...args, '--accept-source-agreements', '--accept-package-agreements'];
  
  if (command === 'xcode-select --install') return [at, ...args];
  
  if (program === 'open' && platform === 'darwin' && /^macappstore:\/\/\S+$/.test(args.join(' '))) return [at, ...args];
  if (command === 'xcodebuild -downloadPlatform iOS') return [at, ...args];
  return null;
}

/** A command as a shell shows it, its program quoted when its path has spaces. */
const shown = (argv: string[]) => argv.map((a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)).join(' ');

/** Starts a program that goes on by itself, Seismic waiting for nothing of it; false where it does not start. */
function detached(cmd: string, args: string[], o: { env?: Env; windowsVerbatimArguments?: boolean } = {}): Promise<boolean> {
  return new Promise((done) => {
    const p = spawn(cmd, args, { detached: true, stdio: 'ignore', ...o });
    p.on('error', () => done(false));
    p.on('spawn', () => (p.unref(), done(true)));
  });
}

/**
 * Opens a file (or a directory) with the system's app for it, on the machine Seismic runs on, which
 * the owner sits at: Finder or Explorer for a directory. A file that is no document (`DOCUMENT`),
 * or any file with `show` ("Show in folder"), is shown in its folder, selected, where the
 * platform can (Linux opens the folder).
 */
export function openWithSystem(path: string, file = false, show = false): Promise<boolean> {
  const reveal = file && (show || !DOCUMENT.test(path));
  const [cmd, ...args] =
    process.platform === 'darwin'
      ? ['open', ...(reveal ? ['-R'] : []), path]
      : process.platform === 'win32'
        ? ['explorer.exe', ...(reveal ? [`/select,${path}`] : [path])]
        : ['xdg-open', reveal ? dirname(path) : path];
  return detached(cmd!, args);
}

/**
 * Opens a terminal that runs `argv`; false where Seismic finds none to open (Linux without one it
 * knows). `closes`: on macOS the window closes once the command succeeded, else it stays for what
 * it said to be read.
 */
export async function openTerminal(argv: string[], platform: string = process.platform, env: Env = process.env, closes = false): Promise<boolean> {
  const line = closes && platform === 'darwin' ? `${shown(argv)} && exit` : shown(argv);
  if (platform === 'darwin') {
    const script = line.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return (await output('osascript', ['-e', 'tell application "Terminal"', '-e', 'activate', '-e', `do script "${script}"`, '-e', 'end tell'], env)) !== null;
  }
  if (platform === 'win32') return detached('cmd.exe', ['/c', `start "Seismic" cmd /k "${line}"`], { env, windowsVerbatimArguments: true });
  
  const keep = ['sh', '-c', `${line}; printf '\\n'; read -r _`];
  for (const [program, ...flag] of [['x-terminal-emulator', '-e'], ['gnome-terminal', '--'], ['konsole', '-e'], ['xfce4-terminal', '-x'], ['kitty'], ['alacritty', '-e'], ['xterm', '-e']] as const) {
    const at = which(program, env);
    if (at) return detached(at, [...flag, ...keep], { env });
  }
  return false;
}

/** The system's dialog for choosing a folder, where there is one: macOS, Windows, Linux with zenity or kdialog. */
function folderDialog(platform: string, env: Env, prompt: string): string[] | null {
  if (platform === 'darwin') return ['osascript', '-e', `POSIX path of (choose folder with prompt ${JSON.stringify(prompt)})`];
  if (platform === 'win32')
    return [
      'powershell',
      '-NoProfile',
      '-STA',
      '-Command',
      "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.ShowNewFolderButton = $false; if ($d.ShowDialog() -eq 'OK') { $d.SelectedPath }",
    ];
  if (which('zenity', env)) return ['zenity', '--file-selection', '--directory', `--title=${prompt}`];
  if (which('kdialog', env)) return ['kdialog', '--getexistingdirectory', homedir(), '--title', prompt];
  return null;
}

/** A program's output, waiting as long as the owner takes (a dialog); null when it fails or is cancelled. */
function waited(argv: string[], env: Env): Promise<string | null> {
  return new Promise((done) => {
    const p = spawn(argv[0]!, argv.slice(1), { env, windowsHide: true });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.on('error', () => done(null));
    p.on('close', (code) => done(code === 0 ? out : null));
  });
}

/**
 * Runs a command to its end, at most `timeout` ms: whether it succeeded, and why not in a line: its last
 * `fatal:` or `error:` line on stderr (git closes with advice after it), else its last line.
 */
export function tried(argv: string[], env: Env, timeout: number): Promise<{ ok: boolean; last: string }> {
  return new Promise((done) => {
    const p = spawn(argv[0]!, argv.slice(1), { env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], detached: NO_TTY });
    let stderr = '';
    const timer = setTimeout(() => {
      
      done({ ok: false, last: 'no answer in time' });
      p.stderr.destroy();
      if (!p.pid) return;
      if (NO_TTY) {
        try { process.kill(-p.pid, 'SIGKILL'); } catch {  }
      } else {
        
        const killer = spawn('taskkill.exe', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        killer.on('error', () => p.kill('SIGKILL'));
        killer.unref();
      }
    }, timeout);
    p.stderr.on('data', (d) => (stderr += d));
    const end = (ok: boolean, why: string) => {
      clearTimeout(timer);
      const lines = stderr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const line = lines.findLast((l) => /^(fatal|error):/i.test(l)) ?? lines.at(-1);
      done({ ok, last: line?.replace(/^(fatal|error):\s*/i, '') || why });
    };
    p.on('error', (e) => end(false, e.message));
    p.on('close', (code) => end(code === 0, `${argv[0]} exited with ${code}`));
  });
}


const NO_PROMPT_ARGS = ['-c', 'core.askPass=', '-c', 'credential.interactive=false'];


const GH_LOGIN_STATUS = ['auth', 'status', '--hostname', 'github.com'];

/**
 * Git consults GIT_SSH after core.sshCommand. Even config Git loads after initializing a clone
 * can still select the transport. Git for Windows also runs extensionless scripts via their shebang.
 */
async function withBatchSsh<T>(env: Env, run: (env: Env) => Promise<T>): Promise<T> {
  if (env.GIT_SSH !== undefined || env.GIT_SSH_COMMAND !== undefined) return run(env);
  const dir = mkdtempSync(join(tmpdir(), 'seismic-ssh-'));
  try {
    
    const ssh = join(dir, 'ssh');
    writeFileSync(ssh, '#!/bin/sh\nexec ssh -o BatchMode=yes "$@"\n', { mode: 0o700 });
    return await run({ ...env, GIT_SSH: ssh });
  } finally {
    
    try { rmSync(dir, { recursive: true, force: true }); } catch {  }
  }
}


const NO_TTY = process.platform !== 'win32';


const REPO_CHECK_MS = 20_000;

/** The folder a request names, as an absolute path. */
function folderOf(input: unknown): string {
  const { path } = (input ?? {}) as { path?: unknown };
  if (typeof path !== 'string' || !path.trim()) throw new BadRequest('invalid', 'a folder');
  return resolve(expandHome(path.trim()));
}


export const WELCOME_FILE = 'welcome';

/** Puts the first card on the project the assistant created, once, when it runs. */
export function welcome(home: string, projects: ProjectRuntime[]) {
  const file = join(home, WELCOME_FILE);
  if (!existsSync(file)) return;
  const id = readFileSync(file, 'utf8').trim();
  rmSync(file, { force: true });
  const c = projects.find((x) => x.id === id);
  if (!c) return;
  const items = c.board.items();
  
  const at = items.length ? { x: Math.max(...items.map((i) => i.x)) + 560, y: Math.min(...items.map((i) => i.y)) } : { x: 0, y: 0 };
  const { title, body } = c.board.t.welcome;
  c.board.create({ title, body, ...at });
}

/** The folder a clone gets: the repository's name, from a URL or `owner/name`. */
export function cloneName(spec: string): string {
  return (
    spec
      .trim()
      .replace(/[/\\]+$/, '')
      .replace(/\.git$/, '')
      .split(/[/:\\]/)
      .at(-1) ?? ''
  );
}

export interface MachineOptions {
  home: string;
  config: Config;
  
  voice?: VoiceSetup;
  env?: Env;
  platform?: string;
  arch?: string;
  
  compiled?: boolean;
  
  agents?: Pick<HarnessCheck, 'begin' | 'set' | 'known'>;
  onHarnessesChange?: (configured: Harness[]) => void;
}


interface Found {
  sections: MachineSection[];
  
  logins: Partial<Record<MachineItem['id'], string[]>>;
}

interface ClaudeLoginSession {
  id: string;
  caller: string;
  token: boolean;
  output: string;
  running: boolean;
  inputSent?: true;
  generatedToken?: string;
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
  ended: Set<() => void>;
  pty?: { process: ReturnType<typeof Bun.spawn>; terminal: Bun.Terminal };
}

/** Reads the complete token block printed by Claude, ignoring its terminal line wrapping. */
function generatedClaudeToken(output: string): string | undefined {
  const block = Bun.stripANSI(output).match(/Your OAuth token \(valid for [^\r\n]+\):\s*(sk-ant-oat01-[\s\w-]+?)\s*Store this token securely\./)?.[1];
  return block?.replace(/\s/g, '');
}

export class MachineSetup {
  private claudeLogin?: ClaudeLoginSession;

  /** A single Claude login process whose PTY belongs to the caller who started it. */
  async interactiveClaudeLogin(caller: string, action: unknown, input?: unknown, token = false, sessionId?: unknown, secure = true): Promise<ClaudeLoginView> {
    const current = this.claudeLogin;
    const owned = current?.caller === caller ? current : undefined;
    const selected = owned?.id === sessionId ? owned : undefined;
    if (!secure && (token || selected?.token)) throw new Forbidden('claudeRenewalHttps', 'Claude token renewal requires HTTPS or local access');
    if (this.platform === 'win32') {
      if (action === 'status') return { terminalOnly: true, output: '', running: false };
      throw new BadRequest('claudeTerminalOnly', 'Open Claude sign-in in a terminal on the Windows host');
    }
    let session = selected;
    if (action === 'stop') {
      if (selected) this.discardClaudeLogin(selected);
    } else if (action === 'start') {
      if (sessionId !== undefined && !selected) throw new BadRequest('claudeLoginEnded', 'That Claude sign-in session has ended');
      if (current?.running && !owned) throw new BadRequest('claudeLoginBusy', 'A Claude login is already running on another device');
      if (current?.token && !owned) throw new BadRequest('claudeTokenPending', 'Another device still has a Claude renewal transcript');
      if (owned?.token && !token) throw new BadRequest('claudeRenewalHere', 'Finish or clear the existing Claude token renewal first');
      session = owned?.token === token && (owned.running || token) ? owned : this.startClaudeLogin(caller, token);
    } else if (action === 'input') {
      if (!selected?.pty || typeof input !== 'string' || !input.trim() || input.length > 2048 || /[\x00-\x1f\x7f]/.test(input)) throw new BadRequest('invalid', 'No active login or invalid input');
      if (selected.inputSent) throw new BadRequest('claudeResponseSent', 'This Claude session already received a response');
      const response = input.trim();
      if (!/^[^\s#]+#[^\s#]+$/.test(response)) throw new BadRequest('claudeResponseIncomplete', 'Paste the complete Claude response including its state');
      selected.inputSent = true;
      selected.pty.terminal.write(`${response}\r`);
    } else if (action === 'status') {
      if (sessionId === undefined && owned?.token === token) session = owned;
    } else throw new BadRequest('invalid', 'Unknown login action');
    if (!session || this.claudeLogin !== session) return { output: '', running: false };
    return { sessionId: session.id, expiresInMs: Math.max(0, session.expiresAt - Date.now()), output: session.output, running: session.running, ...(session.running && !session.pty && { starting: true }), inputSent: session.inputSent, ...(session.generatedToken && { canSaveToken: true }) };
  }

  /** Notifies an owning panel when its renewal is gone, without sending transcript data. */
  watchClaudeRenewal(caller: string, id: string, ended: () => void): () => void {
    const session = this.claudeLogin;
    if (!session?.token || session.caller !== caller || session.id !== id) {
      ended();
      return () => {};
    }
    session.ended.add(ended);
    return () => { session.ended.delete(ended); };
  }

  /**
   * Reserves the session before discovery. Bun owns the spawned PTY so the writer closes at
   * process exit and the reader can signal EOF after delivering the remaining bytes.
   * Claude uses BROWSER to launch its callback URL. In-app sessions leave browser navigation
   * to the initiating page and send Claude's launch to a no-op executable.
   */
  private startClaudeLogin(caller: string, token: boolean): ClaudeLoginSession {
    if (this.claudeLogin) this.discardClaudeLogin(this.claudeLogin);
    const duration = 10 * 60_000;
    const session: ClaudeLoginSession = {
      id: crypto.randomUUID(), caller, token, output: '', running: true,
      ended: new Set(),
      expiresAt: Date.now() + duration,
      timer: setTimeout(() => this.discardClaudeLogin(session), duration).unref(),
    };
    this.claudeLogin = session;
    void this.launchClaudeLogin(session);
    return session;
  }

  /**
   * Launches only the reserved session, resolving Claude without running machine setup probes.
   * The PTY's close status is ignored: Linux reports the close after the child exits as a read
   * error (EIO) where macOS reports EOF. The token parser needs Claude's closing line, so output
   * cut short yields no token.
   */
  private async launchClaudeLogin(session: ClaudeLoginSession): Promise<void> {
    try {
      const { executable } = await this.claudeInstallation();
      if (this.claudeLogin !== session) return;
      if (!executable) throw new BadRequest('invalid', 'Claude Code is not installed.');
      const argv = session.token ? [executable, 'setup-token'] : [executable, 'auth', 'login'];
      const decoder = new TextDecoder();
      const drained = Promise.withResolvers<void>();
      const browser = existsSync('/usr/bin/true') ? '/usr/bin/true' : '/bin/true';
      const process = Bun.spawn(argv, { env: { ...this.env, BROWSER: browser }, windowsHide: true, terminal: {
        cols: 100, rows: 30,
        data: (_, bytes) => {
          if (this.claudeLogin === session) session.output = (session.output + decoder.decode(bytes, { stream: true })).slice(-16_000);
        },
        exit: () => drained.resolve(),
      } });
      const terminal = process.terminal!;
      session.pty = { process, terminal };
      void Promise.all([process.exited, drained.promise]).then(([code]) => {
        if (this.claudeLogin !== session) return;
        session.pty = undefined;
        session.running = false;
        session.output += decoder.decode();
        if (session.token && code === 0) session.generatedToken = generatedClaudeToken(session.output);
        session.output += `\nClaude login ${code !== 0 ? `ended (${code})` : 'finished'}.`;
        terminal.close();
      });
    } catch (error) {
      if (this.claudeLogin !== session) return;
      session.running = false;
      session.output = error instanceof BadRequest ? error.message : 'Claude Code could not be started.';
    }
  }

  private discardClaudeLogin(session: ClaudeLoginSession): void {
    if (this.claudeLogin !== session) return;
    this.claudeLogin = undefined;
    session.output = '';
    session.generatedToken = undefined;
    clearTimeout(session.timer);
    for (const ended of session.ended) ended();
    session.ended.clear();
    session.pty?.process.kill();
    session.pty?.terminal.close();
  }
  harnesses() { return configuredHarnesses(this.o.home, this.o.config.current()); }

  /** Readiness is transient and only affects choices among explicitly connected harnesses. */
  async harnessAvailability() {
    const found = await (this.o.agents?.known() ?? connectedHarnesses());
    const configured = this.harnesses();
    return { configured, ready: configured.filter((h) => found.includes(h)) };
  }

  async setHarness(input: unknown): Promise<Harness[]> {
    const { harness, connected } = (input ?? {}) as { harness?: unknown; connected?: unknown };
    const selected = HARNESSES.find((h) => h === harness);
    if (!selected || typeof connected !== 'boolean') throw new BadRequest('invalid', 'Choose a supported harness.');
    if (connected && !this.harnesses().includes(selected)) {
      const { sections } = await this.check([HARNESS_SECTION[selected], 'git']);
      if (sections.length !== 2 || !sections.every((s) => s.items.length > 0 && s.items.every((i) => i.state === 'ok'))) {
        throw new BadRequest('invalid', 'Finish setting up this harness and check again.');
      }
    }
    
    const configured = this.harnesses();
    saveHarnesses(this.o.home, connected ? [...configured, selected] : configured.filter((h) => h !== selected));
    const saved = this.harnesses();
    this.o.onHarnessesChange?.(saved);
    return saved;
  }

  private job?: MachineJob;

  constructor(private o: MachineOptions) {}

  private get env() {
    return this.o.env ?? process.env;
  }
  private get platform() {
    return this.o.platform ?? process.platform;
  }

  /** `only`: the sections to check, so the assistant can show each as soon as it is known; all where left out. */
  async view(only?: readonly MachineSectionId[]): Promise<MachineView> {
    
    const job = this.job && { ...this.job };
    const { sections } = await this.check(only);
    return {
      platform: this.platform,
      arch: this.o.arch ?? process.arch,
      sections,
      checkedClaude: CHECKED_CLAUDE,
      ...(job ? { job } : {}),
      picker: !!folderDialog(this.platform, this.env, ''),
      cloneInto: homedir(),
    };
  }

  /** Finds the Claude executable and its displayed version without checking sign-in. */
  private async claudeInstallation() {
    const { env, platform } = this;
    const agents = claudeExecutable(env, this.o.compiled ?? COMPILED, platform);
    const own = which('claude', env);
    if (!agents) return { own, executable: own ?? sdkClaude(platform, this.o.arch ?? process.arch), version: `${CHECKED_CLAUDE} (Agent SDK)` };
    const version = (await output(agents, ['--version'], env))?.match(/^(\d+\.\d+\.\d+)/)?.[1];
    return { own, executable: version ? agents : null, version };
  }

  private async check(only?: readonly MachineSectionId[]): Promise<Found> {
    const wants = (id: MachineSectionId) => !only || only.includes(id);
    
    const begun = this.o.agents?.begin();
    const env = this.env;
    const platform = this.platform;
    
    await freshPath(env, platform);
    const family = platform === 'linux' ? linuxFamily() : null;
    const brew = platform === 'darwin' && !!which('brew', env);
    const hint = (id: 'claude' | 'agy' | 'uv' | 'git' | 'gh') => machineHint(id, platform, family, brew);
    /** A missing piece, offered at a click where its first command runs without a password. */
    const missing = (item: Omit<MachineItem, 'state'>): MachineItem => {
      const command = item.install?.commands[0];
      return { ...item, state: 'missing', ...(item.act || (command && runnable(command, env, platform)) ? { act: item.act ?? 'install' } : {}) };
    };
    const logins: Found['logins'] = {};

    const agentsPart = async (): Promise<MachineItem[]> => {
      const { executable: claude, own, version } = await this.claudeInstallation();
      const items: MachineItem[] = [version ? { id: 'claude', state: 'ok', found: version } : missing({ id: 'claude', install: hint('claude') })];
      const status = claude ? await output(claude, ['auth', 'status'], env) : null;
      let account: { loggedIn?: boolean; email?: string; authMethod?: string } = {};
      try {
        account = JSON.parse(status ?? '{}');
      } catch {}
      
      if (account.loggedIn) items.push({ id: 'claudeLogin', state: 'ok', found: account.email ?? account.authMethod ?? '' });
      else if (claude) {
        items.push(missing({ id: 'claudeLogin', install: { commands: [shown([claude === own ? 'claude' : claude, 'auth', 'login'])] }, act: 'login' }));
      } else items.push({ id: 'claudeLogin', state: 'missing' });
      return items;
    };

    const gitPart = async (): Promise<MachineItem[]> => {
      const git = (await output('git', ['--version'], env))?.match(/git version (\S+)/)?.[1];
      if (!git) return [missing({ id: 'git', install: hint('git') })];
      const [name, email] = (await Promise.all([output('git', ['config', '--global', 'user.name'], env), output('git', ['config', '--global', 'user.email'], env)])).map((x) => x?.trim());
      if (name && email) return [{ id: 'git', state: 'ok', found: git }, { id: 'gitUser', state: 'ok', found: `${name} <${email}>` }];
      const [n, e] = ['Your Name', 'you@example.com'];
      const commands = [...(name ? [] : [`git config --global user.name "${n}"`]), ...(email ? [] : [`git config --global user.email "${e}"`])];
      return [
        { id: 'git', state: 'ok', found: git },
        { id: 'gitUser', state: 'missing', ...(name || email ? { found: (name || email)! } : {}), install: { commands }, act: 'identity' },
      ];
    };

    const prPart = async (): Promise<MachineItem[]> => {
      const gh = (await output('gh', ['--version'], env))?.match(/gh version (\S+)/)?.[1];
      if (!gh) return [missing({ id: 'gh', install: hint('gh') }), { id: 'ghLogin', state: 'missing' }];
      
      const auth = await output('gh', GH_LOGIN_STATUS, env);
      if (auth) return [{ id: 'gh', state: 'ok', found: gh }, { id: 'ghLogin', state: 'ok', found: auth.match(/account (\S+)/)?.[1] ?? '' }];
      logins.ghLogin = ['gh', 'auth', 'login', '--hostname', 'github.com'];
      return [{ id: 'gh', state: 'ok', found: gh }, missing({ id: 'ghLogin', install: { commands: ['gh auth login --hostname github.com'] }, act: 'login' })];
    };

    /** Mobile development on a Mac: Xcode, an iPhone simulator, and Safari that Seismic's agents may drive. */
    const mobilePart = async (): Promise<MachineItem[]> => {
      const xcode = (await output('xcodebuild', ['-version'], env))?.match(/^Xcode (\S+)/m)?.[1];
      const items: MachineItem[] = [xcode ? { id: 'xcode', state: 'ok', found: xcode } : missing({ id: 'xcode', install: { commands: ['open macappstore://apps.apple.com/app/id497799835'], url: 'https://apps.apple.com/app/xcode/id497799835' } })];
      if (!xcode) items.push({ id: 'simulator', state: 'missing' });
      else {
        const list = await output('xcrun', ['simctl', 'list', 'devices', 'available'], env);
        const phone = list?.match(/^\s+(iPhone[^(\n]*?)\s+\(/m)?.[1];
        items.push(phone ? { id: 'simulator', state: 'ok', found: phone } : missing({ id: 'simulator', install: { commands: ['xcodebuild -downloadPlatform iOS'] } }));
      }
      
      const user = env.USER ?? userInfo().username;
      if (!which('safaridriver', env)) items.push({ id: 'safaridriver', state: 'missing' });
      else if ((await output('dseditgroup', ['-o', 'checkmember', '-m', user, '_webdeveloper'], env)) !== null) items.push({ id: 'safaridriver', state: 'ok' });
      else {
        logins.safaridriver = ['safaridriver', '--enable'];
        items.push({ id: 'safaridriver', state: 'missing', install: { commands: ['safaridriver --enable'] }, act: 'terminal' });
      }
      
      const axe = which('axe', env);
      if (axe) items.push({ id: 'axe', state: 'ok' });
      else items.push(missing({ id: 'axe', install: brew ? { commands: [AXE_INSTALL], url: AXE_URL } : { commands: [], url: AXE_URL } }));
      return items;
    };

    
    const agyPart = async (): Promise<MachineItem[]> => {
      const agy = installedAgy(env);
      if (!agy) return [missing({ id: 'agy', install: hint('agy') }), { id: 'agyLogin', state: 'missing' }];
      logins.agyLogin = [agy];
      const signedIn = (await output(agy, ['models'], env)) !== null;
      return [{ id: 'agy', state: 'ok', found: agy }, signedIn ? { id: 'agyLogin', state: 'ok' } : missing({ id: 'agyLogin', install: { commands: [shown([agy])] }, act: 'login' })];
    };

    
    const codexPart = async (): Promise<MachineItem[]> => {
      
      const codex = installedCodex(env);
      const version = codex ? (await output(codex, ['--version'], env))?.match(/(\d+\.\d+\.\d+)/)?.[1] : undefined;
      if (!codex || !version) return [missing({ id: 'codex', install: codexHint(platform, brew) }), { id: 'codexLogin', state: 'missing' }];
      logins.codexLogin = [codex, 'login'];
      const signedIn = (await output(codex, ['login', 'status'], env)) !== null;
      return [{ id: 'codex', state: 'ok', found: version }, signedIn ? { id: 'codexLogin', state: 'ok' } : missing({ id: 'codexLogin', install: { commands: [shown([codex === which('codex', env) ? 'codex' : codex, 'login'])] }, act: 'login' })];
    };

    const none = async (): Promise<MachineItem[]> => [];
    
    const [claudeItems, gitItems, codexItems, pr, agyItems, voice, demo, mobile] = await Promise.all([
      wants('needed') ? agentsPart() : none(),
      wants('git') ? gitPart() : none(),
      wants('codex') ? codexPart() : none(),
      wants('pr') ? prPart() : none(),
      wants('agents') ? agyPart() : none(),
      this.o.voice && (wants('voice') || wants('demos')) ? this.o.voice.view() : null,
      wants('demos') ? checkSetup(readDemoSettings(this.o.home), { home: this.o.home, env }) : null,
      platform === 'darwin' && wants('mobile') ? mobilePart() : null,
    ]);
    const ok = (items: MachineItem[], ...ids: string[]) => ids.every((id) => items.some((i) => i.id === id && i.state === 'ok'));
    const signedIn: Record<Harness, boolean> = { claude: ok(claudeItems, 'claude', 'claudeLogin'), codex: ok(codexItems, 'codex', 'codexLogin'), agy: ok(agyItems, 'agy', 'agyLogin') };
    const checked = HARNESSES.filter((h) => wants(HARNESS_SECTION[h]));
    if (begun && checked.length) this.o.agents!.set(checked.filter((h) => signedIn[h]), begun, checked);
    
    const ownUv = (i: MachineItem): MachineItem => (i.id === 'uv' && i.state === 'missing' ? missing({ id: 'uv', install: hint('uv') }) : i);
    const voiceItems = (voice?.items ?? []).map((i): MachineItem => {
      if (i.id === 'recognition' && i.state === 'later') return i.waits ? i : { ...i, act: 'install' };
      if (i.state === 'missing' && i.id !== 'recognition') return ownUv(missing(i));
      return i;
    });
    const demoItems = (demo?.items ?? [])
      .map((i): MachineItem => (i.id === 'voice' && i.state === 'missing' ? { ...i, act: 'install' } : i.state === 'missing' ? ownUv(missing(i)) : i))
      
      .filter((i) => !voiceItems.some((v) => v.id === i.id && v.state === i.state));
    const mb = (items: MachineItem[]) => items.reduce((n, i) => n + (i.state === 'missing' || i.state === 'later' ? (i.mb ?? 0) : 0), 0);
    const sections: MachineSection[] = [
      { id: 'needed' as const, items: claudeItems, mb: 0 },
      { id: 'git' as const, items: gitItems, mb: 0 },
      { id: 'codex' as const, items: codexItems, mb: 0 },
      { id: 'agents' as const, items: agyItems, mb: 0 },
      { id: 'pr' as const, items: pr, mb: 0 },
      ...(voice ? [{ id: 'voice' as const, items: voiceItems, mb: voice.fetch.mb }] : []),
      { id: 'demos' as const, items: demoItems, mb: mb(demoItems) },
      ...(mobile ? [{ id: 'mobile' as const, items: mobile, mb: 0 }] : []),
    ].filter((x) => wants(x.id));
    return { sections, logins };
  }

  private async item(section: MachineSectionId, id: MachineItem['id']) {
    const found = await this.check();
    const item = found.sections.find((s) => s.id === section)?.items.find((i) => i.id === id);
    if (!item) throw new BadRequest('invalid', `no ${id} among ${section}`);
    return { item, found };
  }

  /** Installs one piece in the background; the view says how far it got. */
  async install(input: unknown): Promise<MachineView> {
    const { section, id } = (input ?? {}) as { section?: MachineSectionId; id?: MachineItem['id'] };
    this.idle();
    const { item } = await this.item(section!, id!);
    if (item.act !== 'install') throw new BadRequest('invalid', `Seismic does not install ${id}`);
    console.log(`Seismic: installing ${id} (${section})`);
    return this.startJob(
      { kind: 'install', section, id },
      async (log) => {
        if (section === 'voice' && id === 'recognition') {
          await this.o.voice!.install();
          await this.o.voice!.finished();
        } else if (section === 'demos' && id === 'voice') await installVoice(readDemoSettings(this.o.home), log, this.o.home);
        else await this.run(runnable(item.install!.commands[0]!, this.env, this.platform)!, log);
        
        extendPath(this.env, this.platform);
        await freshPath(this.env, this.platform);
        console.log(`Seismic: ${id} installed`);
      },
      (e) => {
        console.error(`Seismic: installing ${id} failed: ${e.message}`);
        return e.message;
      },
    );
  }

  /** Refuses a job while one runs: one installation or clone at a time. */
  private idle() {
    if (this.job?.running) throw new BadRequest('setupBusy', 'an installation or a clone is running');
  }

  /**
   * Runs `work` in the background as the job the view follows, the last line of its output on the
   * job as it goes (`log`); `failed` says what went wrong, for the job's error.
   */
  private startJob(kind: Pick<MachineJob, 'kind' | 'section' | 'id'>, work: (log: (line: string) => void, job: MachineJob) => Promise<void>, failed: (e: Error) => string): Promise<MachineView> {
    this.idle();
    const job: MachineJob = (this.job = { ...kind, running: true, line: '' });
    work((line) => (job.line = line.slice(0, 300)), job)
      .catch((e: Error) => void (job.error = failed(e)))
      .finally(() => (job.running = false));
    return this.view();
  }

  
  /** `noTty`: without the terminal Seismic was started from, for a command that must not ask (`NO_TTY`). */
  private run(argv: string[], log: (line: string) => void, env: Env = this.env, noTty = false): Promise<void> {
    
    const named = argv.filter((a, i) => a !== '-c' && argv[i - 1] !== '-c');
    return new Promise((done, fail) => {
      const p = spawn(argv[0]!, argv.slice(1), { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], detached: noTty && NO_TTY });
      let last = '';
      const take = (d: Buffer) => {
        
        const lines = String(d).split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);
        if (lines.length) log((last = lines.at(-1)!));
      };
      p.stdout.on('data', take);
      p.stderr.on('data', take);
      p.on('error', fail);
      p.on('close', (code) => (code === 0 ? done() : fail(new Error(`${shown(named.slice(0, 3))} exited with ${code}${last ? `: ${last}` : ''}`))));
    });
  }

  /**
   * Opens a terminal that logs in; `opened: false` where Seismic finds none, and the command is to be
   * run by hand. `token`: Claude's login for the sessions that run on a token, `claude setup-token`,
   * whose token the owner then gives Seismic (`saveToken`).
   */
  async login(input: unknown): Promise<{ opened: boolean; command: string }> {
    const { section, id, token } = (input ?? {}) as { section?: MachineSectionId; id?: MachineItem['id']; token?: boolean };
    if (section === 'needed' && id === 'claudeLogin') {
      await freshPath(this.env, this.platform);
      const { executable } = await this.claudeInstallation();
      if (!executable) throw new BadRequest('invalid', 'Claude Code is not installed.');
      const argv = token ? [executable, 'setup-token'] : [executable, 'auth', 'login'];
      return { opened: await openTerminal(argv, this.platform, this.env), command: shown(argv) };
    }
    const { item, found } = await this.item(section!, id!);
    const login = found.logins[item.id];
    if (!login || (item.act !== 'login' && item.act !== 'terminal')) throw new BadRequest('invalid', `${id} needs no login`);
    if (token) throw new BadRequest('invalid', `${id} takes no token`);
    return { opened: await openTerminal(login, this.platform, this.env, item.act === 'terminal'), command: shown(login) };
  }

  /** The token the owner got from `claude setup-token`, for the sessions that run on a token. */
  saveToken(caller: string, input: unknown): { saved: true } {
    const { token, sessionId } = (input ?? {}) as { token?: unknown; sessionId?: unknown };
    const current = this.claudeLogin;
    const renewal = current?.token && current.caller === caller && current.id === sessionId ? current : undefined;
    if (sessionId !== undefined && !renewal) throw new BadRequest('claudeLoginEnded', 'That renewal session has ended');
    if (sessionId === undefined && current?.token && current.caller === caller) throw new BadRequest('claudeRenewalSave', 'The active renewal session must be identified to save a token');
    const value = token === undefined ? renewal?.generatedToken : typeof token === 'string' ? token.trim() : undefined;
    if (!value || /\s/.test(value)) throw new BadRequest('invalid', 'not a token');
    saveClaudeToken(this.o.home, value, this.env);
    if (renewal) this.discardClaudeLogin(renewal);
    return { saved: true };
  }

  /** git's name and e-mail for commits, as the owner gives them. */
  async identity(input: unknown): Promise<MachineView> {
    const { name, email } = (input ?? {}) as { name?: unknown; email?: unknown };
    for (const [key, value] of [
      ['user.name', name],
      ['user.email', email],
    ] as const) {
      if (typeof value !== 'string' || !value.trim()) continue;
      if ((await output('git', ['config', '--global', key, value.trim()], this.env)) === null) throw new BadRequest('invalid', `git config ${key} failed`);
    }
    return this.view();
  }

  /** A folder chosen in the system's dialog; null when the owner cancelled it. */
  async pick(prompt: string): Promise<{ path: string | null }> {
    const argv = folderDialog(this.platform, this.env, prompt);
    if (!argv) throw new BadRequest('invalid', 'no folder dialog here');
    const out = (await waited(argv, this.env))?.trim();
    return { path: out ? out.replace(/(?<=.)[/\\]$/, '') : null };
  }

  /** A folder the owner names for the first project: whether it holds a repository, and its main branch. */
  async folder(input: unknown): Promise<SetupFolder> {
    const path = folderOf(input);
    try {
      return { repo: true, branch: (await repoInfoAsync(path)).branch };
    } catch {
      return (await withoutGit(path)) ? { repo: false, folder: true } : { repo: false };
    }
  }

  /** What the first commit of a folder without git would hold; changes nothing. */
  async gitPreview(input: unknown): Promise<GitSetupPreview> {
    return previewGitSetup(folderOf(input));
  }

  /** Sets up git in a folder that has none, with its first commit; the owner saw the preview. */
  async gitSetup(input: unknown): Promise<{ branch: string }> {
    return setUpGit(folderOf(input));
  }

  /**
   * Both check and clone use gh's login for GitHub HTTPS when available. Otherwise an explicit clone
   * can use Git's configured helpers, while a background check skips them because they can open dialogs.
   */
  private async route(spec: string, action: 'check' | 'clone'): Promise<{ argv: (verb: string[]) => string[]; url: string; github: boolean; ghLogin: boolean; env: Env }> {
    const short = /^[\w.-]+\/[\w.-]+$/.test(spec);
    const githubOrigin = /^https?:\/\/(?:www\.)?github\.com\//i;
    const github = short || githubOrigin.test(spec);
    const url = short ? `https://github.com/${spec}.git` : expandHome(spec.replace(githubOrigin, 'https://github.com/'));
    
    const { GIT_ASKPASS: _git, SSH_ASKPASS: _ssh, ...rest } = this.env;
    const env: Env = {
      ...rest,
      GIT_TERMINAL_PROMPT: '0',
      GCM_INTERACTIVE: 'never',
      GH_PROMPT_DISABLED: '1',
      SSH_ASKPASS_REQUIRE: 'never',
    };
    const ghLogin = github && (await tried(['gh', ...GH_LOGIN_STATUS], env, 30_000)).ok;
    
    const helper = action === 'check' || ghLogin ? ['-c', 'credential.helper='] : [];
    if (ghLogin) helper.push('-c', 'credential.https://github.com.helper=!gh auth git-credential');
    return { argv: (verb) => ['git', ...NO_PROMPT_ARGS, ...helper, ...verb], url, github, ghLogin, env };
  }

  /**
   * Whether Git can list the repository's branches in the background. An explicit clone can also
   * use saved credentials from configured helpers if this check could not read the repository.
   */
  async repo(input: unknown): Promise<SetupRepoCheck> {
    const { clone } = (input ?? {}) as { clone?: unknown };
    const spec = typeof clone === 'string' ? clone.trim() : '';
    if (!spec) throw new BadRequest('invalid', 'a repository to clone');
    const { argv, url, github, ghLogin, env } = await this.route(spec, 'check');
    
    const { ok, last } = await withBatchSsh({ ...env, LC_ALL: 'C' }, (gitEnv) =>
      tried(argv(['ls-remote', '--heads', '--', url]), gitEnv, REPO_CHECK_MS),
    );
    if (ok) return { readable: true };
    const needsPassword = /^(unable to get password from user|could not read (username|password) for .+: terminal prompts disabled)$/i.test(last);
    return { readable: false, error: last, github, ghLogin, ...(needsPassword ? { needsPassword: true } : {}) };
  }

  /** The first project: a repository's folder, saved at once; or a clone of one, in the background. */
  async project(input: unknown): Promise<FirstProject | MachineView> {
    const { path, clone, into, git, agents } = (input ?? {}) as { path?: unknown; clone?: unknown; into?: unknown; git?: unknown; agents?: unknown };
    if (agents !== undefined && !Array.isArray(agents)) throw new BadRequest('invalid', 'Choose supported harnesses.');
    const configured = agents && HARNESSES.filter((h) => agents.includes(h));
    if (typeof path === 'string' && path.trim()) return this.add(resolve(expandHome(path.trim())), git === false, configured);
    if (typeof clone !== 'string' || !clone.trim()) throw new BadRequest('invalid', 'a folder or a repository to clone');
    this.idle();
    const spec = clone.trim();
    const name = cloneName(spec);
    if (!name) throw new BadRequest('invalid', `no repository in ${spec}`);
    const dest = join(resolve(expandHome(typeof into === 'string' && into.trim() ? into.trim() : homedir())), name);
    if (existsSync(dest)) throw new BadRequest('cloneTarget', `${dest} exists`);
    const { argv: gitArgv, url, env } = await this.route(spec, 'clone');
    const argv = gitArgv(['clone', '--progress', '--', url, dest]);
    console.log(`Seismic: cloning ${spec} into ${dest}`);
    return this.startJob(
      { kind: 'clone' },
      async (log, job) => {
        await withBatchSsh(env, (gitEnv) => this.run(argv, log, gitEnv, true));
        ({ project: job.project, branch: job.branch, opens: job.opens } = await this.add(dest, false, configured));
      },
      (e) => {
        console.error(`Seismic: cloning ${spec} failed: ${e.message}`);
        return e instanceof BadRequest ? e.message : e.message.split('\n').at(-1)!;
      },
    );
  }

  /** Adds the repository as a project of its own and saves the configuration; Seismic runs it at once. `folder`: a folder that stays without git. */
  private async add(path: string, folder = false, configured?: Harness[]): Promise<FirstProject> {
    const worker = agentSetting(this.o.home, 'worker');
    const onboarding = configured && { worker: { ...worker, harness: firstProjectHarness(configured, worker.harness) }, harnesses: configured };
    let next = [...this.o.config.current(), { repos: [{ path, ...(folder ? { git: false as const } : {}) }] }];
    let { problems, resolved } = await this.o.config.check(next, onboarding);
    
    if (!folder && resolved.at(-1)?.repos[0]?.workstations === 'clones') {
      next = [...next.slice(0, -1), { repos: [{ path, clones: CLONES }] }];
      ({ problems, resolved } = await this.o.config.check(next, onboarding));
    }
    const problem = problems.find(blocksSaving);
    if (problem) throw new BadRequest(problem.code === 'notRepo' ? 'notRepo' : 'config', problem.detail);
    const project = resolved.at(-1)!.id;
    
    
    const welcomeFile = join(this.o.home, WELCOME_FILE);
    const undo = agentsAsNow(this.o.home);
    let saved;
    try {
      writeFileSync(welcomeFile, project);
      if (configured) {
        saveFirstHarnesses(this.o.home, configured);
        this.o.onHarnessesChange?.(this.harnesses());
      }
      saved = await this.o.config.save(next);
    } catch (e) {
      if (!this.o.config.current().some((c) => c.repos.some((r) => resolve(r.path) === path))) {
        rmSync(welcomeFile, { force: true });
        try {
          undo();
          this.o.onHarnessesChange?.(this.harnesses());
        } catch (again) {
          console.error(`Seismic: the agents' defaults could not be put back: ${(again as Error).message}`);
        }
      }
      throw e;
    }
    const { restarting, applied } = saved;
    return { project, branch: folder ? '' : (await repoInfoAsync(path)).branch, opens: restarting || !!applied };
  }
}
