import type { ClaudeLoginView } from '../../core/login';
import type { FirstProject, GitSetupPreview, Harness, HarnessAvailability, MachineSectionId, MachineView, SetupFolder, SetupRepoCheck } from '../../core/types';
import type { MachineSetup } from '../machine';
import { NotFound } from '../notFound';

/**
 * What this machine needs for Seismic to run, as the setup assistant checks it: the agent harnesses
 * and what else it lists. A Seismic without a setup of its own has none, and each call is then
 * refused with `NotFound`.
 */
export class MachineService {
  constructor(private readonly machine: MachineSetup | undefined) {}

  /** The harnesses connected on this machine. */
  async getHarnesses(): Promise<Harness[]> {
    return this.requireMachine().harnesses();
  }

  /** The harnesses connected on this machine; none known where this Seismic has no machine setup. */
  async findHarnesses(): Promise<Harness[] | undefined> {
    return this.machine?.harnesses();
  }

  /** The connected harnesses and those of them that are ready now. */
  async getHarnessAvailability(): Promise<HarnessAvailability> {
    return this.requireMachine().harnessAvailability();
  }

  /** Connects or disconnects a harness (`{ harness, connected }`); answers the connected ones as they then read. A harness not yet set up is refused. */
  async setHarness(input: unknown): Promise<Harness[]> {
    return this.requireMachine().setHarness(input);
  }

  /** The setup assistant's sections (all, or the named ones) as they stand. */
  async getMachine(sections?: readonly MachineSectionId[]): Promise<MachineView> {
    return this.requireMachine().view(sections);
  }

  /** Installs one item of a section (`{ section, id }`). */
  async install(input: unknown): Promise<MachineView> {
    return this.requireMachine().install(input);
  }

  /** Opens the login of an item in a terminal (`{ section, id, token? }`). */
  async login(input: unknown): Promise<{ opened: boolean; command: string }> {
    return this.requireMachine().login(input);
  }

  async interactiveClaudeLogin(caller: string, action: unknown, input?: unknown, token?: boolean, sessionId?: unknown, secure?: boolean): Promise<ClaudeLoginView> {
    return this.requireMachine().interactiveClaudeLogin(caller, action, input, token, sessionId, secure);
  }

  watchClaudeRenewal(caller: string, id: string, ended: () => void): () => void {
    return this.requireMachine().watchClaudeRenewal(caller, id, ended);
  }

  /** Saves an access token (`{ token }`). */
  async saveToken(caller: string, input: unknown): Promise<void> {
    this.requireMachine().saveToken(caller, input);
  }

  /** Sets the git identity (`{ name, email }`). */
  async saveIdentity(input: unknown): Promise<MachineView> {
    return this.requireMachine().identity(input);
  }

  /** Opens the system's folder picker with a prompt; the chosen path, or none. */
  async pickFolder(prompt: string): Promise<{ path: string | null }> {
    return this.requireMachine().pick(prompt);
  }

  /** What a folder is for a first project (`{ path }`). */
  async checkFolder(input: unknown): Promise<SetupFolder> {
    return this.requireMachine().folder(input);
  }

  /** What a repository to clone is (`{ clone }`). */
  async checkRepository(input: unknown): Promise<SetupRepoCheck> {
    return this.requireMachine().repo(input);
  }

  /** What making a folder a git repository would write (`{ path }`). */
  async previewGit(input: unknown): Promise<GitSetupPreview> {
    return this.requireMachine().gitPreview(input);
  }

  /** Makes a folder a git repository (`{ path }`). */
  async setUpGit(input: unknown): Promise<{ branch: string }> {
    return this.requireMachine().gitSetup(input);
  }

  /** Makes the first project, of a folder or a clone (`{ path, git?, agents? }` or `{ clone, into, agents? }`). */
  async createFirstProject(input: unknown): Promise<FirstProject | MachineView> {
    return this.requireMachine().project(input);
  }

  private requireMachine(): MachineSetup {
    if (!this.machine) throw new NotFound('noConfiguration', 'this Seismic runs without a setup of its own');
    return this.machine;
  }
}
