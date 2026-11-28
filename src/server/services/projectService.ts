import { NotFound } from '../notFound';
import type { ProjectRuntime } from '../project';

/**
 * Which project a thing belongs to, across the projects that run: the project by its id, and the one
 * a group, a canvas or a chat is on. An unknown one is refused with `NotFound`.
 */
export class ProjectService {
  constructor(
    private readonly projectById: (projectId: string) => ProjectRuntime | undefined,
    private readonly projects: () => ProjectRuntime[],
    private readonly projectOfChat: (chatId: number) => ProjectRuntime | undefined,
    private readonly projectOfPreference: (preferenceId: number) => ProjectRuntime | undefined,
    private readonly projectOfSettingProposal: (proposalId: number) => ProjectRuntime | undefined,
  ) {}

  /** The projects that run. */
  async getProjectRuntimes(): Promise<ProjectRuntime[]> {
    return this.projects();
  }

  /** The project with this id (a `?project=` or a body field); none sent, or an unknown one, is refused. */
  async getProjectRuntime(projectId: string | null): Promise<ProjectRuntime> {
    const project = projectId ? this.projectById(projectId) : undefined;
    if (!project) throw new NotFound('unknownProject', 'unknown project');
    return project;
  }

  /** The project of this group. */
  async getProjectRuntimeForGroup(groupId: string): Promise<ProjectRuntime> {
    const project = this.projects().find((candidate) => candidate.board.hasGroup(groupId));
    if (!project) throw new NotFound('unknownGroup', 'unknown group');
    return project;
  }

  /** The project of this canvas. */
  async getProjectRuntimeForCanvas(canvasId: string): Promise<ProjectRuntime> {
    const project = this.projects().find((candidate) => candidate.board.hasCanvas(canvasId));
    if (!project) throw new NotFound('unknownCanvas', 'unknown canvas');
    return project;
  }

  /** The project of this looked-up thread (its id as a URL gives it), and the thread's number. */
  async getProjectRuntimeForThread(threadId: string): Promise<{ project: ProjectRuntime; thread: number }> {
    const thread = Number(threadId);
    const project = Number.isSafeInteger(thread) ? this.projects().find((candidate) => candidate.board.threadTalk(thread).length > 0) : undefined;
    if (!project) throw new NotFound('unknownThread', 'unknown thread');
    return { project, thread };
  }

  /** The project of this preference or rule proposal (its id as a URL gives it), and its number. */
  async getProjectRuntimeForPreference(preferenceId: string): Promise<{ project: ProjectRuntime; preference: number }> {
    const preference = Number(preferenceId);
    const project = Number.isSafeInteger(preference) ? this.projectOfPreference(preference) : undefined;
    if (!project) throw new NotFound('unknownPreference', 'unknown preference');
    return { project, preference };
  }

  /** The project of this setting proposal (its id as a URL gives it), and its number. */
  async getProjectRuntimeForSettingProposal(proposalId: string): Promise<{ project: ProjectRuntime; proposal: number }> {
    const proposal = Number(proposalId);
    const project = Number.isSafeInteger(proposal) ? this.projectOfSettingProposal(proposal) : undefined;
    if (!project) throw new NotFound('unknownSetting', 'unknown setting proposal');
    return { project, proposal };
  }

  /** The project of this chat (its id as a URL gives it), and the chat's number. */
  async getProjectRuntimeForChat(chatId: string): Promise<{ project: ProjectRuntime; chat: number }> {
    const chat = Number(chatId);
    const project = Number.isSafeInteger(chat) ? this.projectOfChat(chat) : undefined;
    if (!project) throw new NotFound('unknownChat', 'unknown chat');
    return { project, chat };
  }
}
