import type { DemoSettingsView, DemoVoiceCheck, Harness, ModelInfo, ProjectReposView, ProjectSettingsView } from '../../core/types';
import type { SetupCheck } from '../../../plugin/skills/demo/lib/setup.ts';
import type { Config } from '../config';
import { NotFound } from '../notFound';
import type { OwnerSettings } from '../ownerSettings';
import type { ProjectRuntime } from '../project';
import { agentsView } from '../settings';

export type AgentHarness = 'codex' | 'agy';

/**
 * What a Seismic with a configuration of its own keeps: the configuration of its projects, the
 * owner's settings and the model catalogs of the agents. One without has none of them, and each is
 * then refused with `NotFound`.
 */
export class ConfigurationService {
  constructor(
    private readonly config: Config | undefined,
    private readonly ownerSettings: OwnerSettings | undefined,
    private readonly modelsOf: ((harness: AgentHarness) => Promise<ModelInfo[]>) | undefined,
  ) {}

  /** The configuration of the projects and their repositories. */
  async getConfig(): Promise<Config> {
    if (!this.config) throw new NotFound('noConfiguration', 'this Seismic runs without a configuration of its own');
    return this.config;
  }

  /** A project's own settings, the agents' models of the configuration they fall back on, and the connected harnesses (none known without a machine setup). */
  async getProjectSettings(project: ProjectRuntime, harnesses: Harness[] | undefined): Promise<ProjectSettingsView> {
    const config = await this.getConfig();
    return { settings: project.settings(), agents: agentsView(config.home).agents, harnesses };
  }

  /** Saves some of a project's own settings into the configuration; they apply at once. */
  async saveProjectSettings(project: ProjectRuntime, input: unknown): Promise<void> {
    await (await this.getConfig()).saveProject(project.id, input);
  }

  /** The repositories of a project as the configuration holds them. */
  async getProjectRepos(project: ProjectRuntime): Promise<ProjectReposView> {
    return (await this.getConfig()).projectView(project.id);
  }

  /** Saves one repository's entry of a project into the configuration; it applies at once. */
  async saveProjectRepo(project: ProjectRuntime, input: unknown): Promise<ProjectReposView> {
    return (await this.getConfig()).saveRepo(project.id, input);
  }

  /** What the demo voice settings (a draft) would do, without saving. */
  async checkDemoVoice(input: unknown): Promise<DemoVoiceCheck> {
    return (await this.getConfig()).checkDemo(input);
  }

  /** What the demo settings need on this machine, and what is missing. */
  async setUpDemo(input: unknown): Promise<SetupCheck> {
    return (await this.getConfig()).demoSetup(input);
  }

  /** Installs the demo voice the settings name. */
  async installDemoVoice(input: unknown): Promise<DemoSettingsView> {
    return (await this.getConfig()).installDemoVoice(input);
  }

  /** A spoken sample (WAV) of the demo voice the settings name. */
  async sampleDemoVoice(input: unknown): Promise<Uint8Array<ArrayBuffer>> {
    return (await this.getConfig()).sampleDemoVoice(input);
  }

  /** The owner's system-level settings. */
  async getOwnerSettings(): Promise<OwnerSettings> {
    if (!this.ownerSettings) throw new NotFound('noConfiguration', 'this Seismic keeps no settings of its own');
    return this.ownerSettings;
  }

  /** The models of the harness. */
  async getAgentModels(harness: AgentHarness): Promise<ModelInfo[]> {
    if (!this.modelsOf) throw new NotFound('noConfiguration', 'this Seismic keeps no settings of its own');
    return this.modelsOf(harness);
  }
}
