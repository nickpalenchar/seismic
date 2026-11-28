import type { ProjectRuntime } from './project';

/**
 * The projects that run in this Seismic, by their ids, and the lookups that find the project of a
 * chat, a rule or a setting proposal from their global ids. The server fills it as projects come and go.
 */
export class ProjectRegistry {
  constructor(private readonly byId: Map<string, ProjectRuntime> = new Map()) {}

  /** The project with this id. */
  get(projectId: string): ProjectRuntime | undefined {
    return this.byId.get(projectId);
  }

  /** The projects that run. */
  all(): ProjectRuntime[] {
    return [...this.byId.values()];
  }

  /** The project of this chat. */
  ofChat(chatId: number): ProjectRuntime | undefined {
    return this.projectFor((project) => project.dataStore.chats.projectOf(chatId));
  }

  /** The project of this rule or rule proposal. */
  ofPreference(preferenceId: number): ProjectRuntime | undefined {
    return this.projectFor((project) => project.dataStore.preferences.projectOf(preferenceId));
  }

  /** The project of this setting proposal. */
  ofSettingProposal(proposalId: number): ProjectRuntime | undefined {
    return this.projectFor((project) => project.dataStore.settingProposals.projectOf(proposalId));
  }

  private projectFor(projectIdOf: (project: ProjectRuntime) => string | undefined): ProjectRuntime | undefined {
    const first = this.all()[0];
    const projectId = first && projectIdOf(first);
    return projectId === undefined ? undefined : this.byId.get(projectId);
  }
}
