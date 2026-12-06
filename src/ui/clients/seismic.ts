




import type { CardDiff } from '../../core/diff';
import type { ClaudeLoginView } from '../../core/login';
import type { AgentSetting, Canvas, CardAction, CardEvent, Feedback, FeedbackAnswer, PlanHistory, Skill, Group, ManualAnchor, CardPatch, ChatElsewhere, ModelInfo, ConfigSaved, ConfigView, ConfigChecked, DemoSitesView, DeveloperView, SourceUpdate, GithubRepoList, GithubRepoView, NewCard, CloudPreset, DemoSettings, DemoSettingsView, DemoVoiceCheck, FirstProject, GitSetupPreview, MachineItem, MachineSectionId, MachineView, SetupFolder, SetupRepoCheck, VoiceSetupView, ProjectDemoSiteState, ProjectReposView, RepoConfig, ProjectSettings, ProjectSettingsView, Harness, HarnessAvailability, RepoTrust, SettingsShared, AccessView, AwayView, Pairing, RemoteSetting, Item, OwnerSetting, OwnerSettingChanges, OwnerSettingViews, ProjectConfig } from '../../core/types';
import type { SetupCheck } from '../../../plugin/skills/demo/lib/setup';
import { type AddSiteInput, agentSettingsSaved, call, send, cardBack, cardRemoved, cardSaved, projectOf, shownProject, snapshotsOf } from '../api';


const TIMEOUT_MS = 60_000;

/** The URL of the card `id` in the API; the server finds the project it is on. */
export const getCardById = (id: string) => `/api/v1/cards/${encodeURIComponent(id)}`;

type WriteOptions = {
  
  shown?: (project: string, card: Item, seen: number) => void;
  
  timeoutMs?: number | null;
  keepalive?: boolean;
};

/** A write to the card `id` (to `path` under its URL) that answers with the card, which the project shows at once. */
async function writeCard(id: string, method: string, path: string, body: unknown, { shown = cardSaved, timeoutMs = TIMEOUT_MS, keepalive = false }: WriteOptions = {}): Promise<Item> {
  const project = projectOf(id);
  const seen = snapshotsOf(project);
  const { card } = await call<{ card: Item }>(method, `${getCardById(id)}${path}`, body, keepalive, timeoutMs ?? undefined);
  shown(project, card, seen);
  return card;
}

/** "Share on approval" on the card's demo: whether approving puts its latest demo on the page. */
export const setShareOnApproval = (id: string, onApproval: boolean) => writeCard(id, 'PATCH', '/share', { onApproval });

/** Changes to the card `id` (its title, text, place, labels; a plan's fold), answered with the card. */
export const patchCard = (id: string, patch: CardPatch) => writeCard(id, 'PATCH', '', patch);

/** The card `id` deleted (its undo is `restoreCard`): the project stops showing it at once. */
export async function removeCard(id: string): Promise<void> {
  const project = projectOf(id);
  const seen = snapshotsOf(project);
  await call<void>('DELETE', getCardById(id), undefined, false, TIMEOUT_MS);
  cardRemoved(project, id, seen);
}

/** A deleted card brought back (the undo of `removeCard`): the project shows it again at once. */
export const restoreCard = (id: string) => writeCard(id, 'POST', '/restore', undefined, { shown: cardBack });

/** The card `id` archived: it leaves the shown project at once; the answer is the card as the archive shows it. */
export const archiveCard = (id: string) => writeCard(id, 'POST', '/archive', undefined, { shown: (project, card, seen) => cardRemoved(project, card.id, seen) });

/** The archived card `id` back on the project (also the undo of `archiveCard`): it shows again at once. */
export const unarchiveCard = (id: string) => writeCard(id, 'POST', '/unarchive', undefined, { shown: cardBack });

/**
 * The card started: Seismic judges when its agent begins (`agent`: the one picked in the Start menu);
 * a plan, all its planned workstreams. `skipWaitForCards`: "Start anyway" on a card waiting behind others.
 */
export const startCardAgent = (id: string, { agent, skipWaitForCards = false }: { agent?: AgentSetting; skipWaitForCards?: boolean } = {}) =>
  writeCard(id, 'POST', '/start', { ...(agent ? { agent } : {}), ...(skipWaitForCards ? { skipWaitForCards } : {}) });

/** "Take out of the queue": the card's start taken back before its agent begins; on a plan, its workstreams' not yet planned. */
export const dequeueCard = (id: string) => writeCard(id, 'POST', '/dequeue', {});

/** The owner writes to the card (its agent, a Question card's thread, a review card's decisions on its findings); `keepalive` for one sent as the page goes. */
export const sendCardMessage = (id: string, message: Extract<CardAction, { action: 'message' }>, keepalive = false) =>
  writeCard(id, 'POST', '/message', message, { keepalive });

/** The owner answers the question the card waits on; `keepalive` for one sent as the page goes. */
export const answerCard = (id: string, answer: Extract<CardAction, { action: 'answer' }>, keepalive = false) =>
  writeCard(id, 'POST', '/answer', answer, { keepalive });

/** The card's agent paused (`safePoint`: when its turn ends). */
export const pauseCard = (id: string, { safePoint = false }: { safePoint?: boolean } = {}) => writeCard(id, 'POST', '/pause', safePoint ? { safePoint } : {});

/** The paused card's agent goes on (a card at its retry limit tries again). */
export const resumeCard = (id: string) => writeCard(id, 'POST', '/resume', {});

/** The card snoozed until `until`. */
export const snoozeCard = (id: string, until: string) => writeCard(id, 'POST', '/snooze', { until });

/** The snoozed card woken before its time. */
export const wakeCard = (id: string) => writeCard(id, 'POST', '/wake', {});

/** When the accepted proposal starts (`at`), or with `null` no longer at a time. */
export const setCardStartAt = (id: string, at: string | null) => writeCard(id, 'POST', '/start-at', { at });

/** The card's agent stopped: the card is planned again. */
export const stopCardAgent = (id: string) => writeCard(id, 'POST', '/stop', {});

/**
 * The card's work approved (`direct`: onto main where it would go out as a pull request). The answer
 * waits for what the approval does, a landing onto main included, so the page waits as long.
 */
export const approveCard = (id: string, { direct = false }: { direct?: boolean } = {}) => writeCard(id, 'POST', '/approve', direct ? { direct } : {}, { timeoutMs: null });

/** One of the owner's system-level settings, as it reads. */
export const getSetting = async <N extends OwnerSetting>(name: N): Promise<OwnerSettingViews[N]> =>
  (await call<{ setting: OwnerSettingViews[N] }>('GET', `/api/v1/settings/${name}`, undefined, false, TIMEOUT_MS)).setting;

/** One of the owner's settings saved on its own (the fields it changes), answered with it as it then reads. */
export async function saveSetting<N extends OwnerSetting>(name: N, change: OwnerSettingChanges[N]): Promise<OwnerSettingViews[N]> {
  const { setting } = await call<{ setting: OwnerSettingViews[N] }>('PUT', `/api/v1/settings/${name}`, change, false, TIMEOUT_MS);
  if (name === 'agents' || name === 'codexAutoReview') agentSettingsSaved();
  return setting;
}

/** Several of the owner's settings saved at once, answered with all of them. */
export async function saveSettings(changes: Partial<OwnerSettingChanges>): Promise<OwnerSettingViews> {
  const { settings } = await call<{ settings: OwnerSettingViews }>('PATCH', '/api/v1/settings', changes, false, TIMEOUT_MS);
  if ('agents' in changes || 'codexAutoReview' in changes) agentSettingsSaved();
  return settings;
}

/** Seismic's configuration: its projects and their repositories, as the Configuration sheet shows them. */
export const getConfiguration = async (timeoutMs = TIMEOUT_MS): Promise<ConfigView> => (await call<{ configuration: ConfigView }>('GET', '/api/v1/configuration', undefined, false, timeoutMs)).configuration;

/**
 * The configuration saved with the sheet's Save: what came of it (applied at once, or a restart to
 * come) and the configuration as it then reads. Applying waits for git to read the projects it changed.
 */
export const saveConfiguration = (projects: ProjectConfig[]) => call<{ saved: ConfigSaved; configuration: ConfigView }>('PUT', '/api/v1/configuration', projects, false, TIMEOUT_MS);

/** The chats with Seismic on every project that runs, the latest first. */
export const getEveryChat = async (): Promise<ChatElsewhere[]> => (await call<{ chats: ChatElsewhere[] }>('GET', '/api/v1/chats', undefined, false, TIMEOUT_MS)).chats;

/** A new chat with Seismic on the project (the one with nothing said in it yet, where there is one): its id. */
export const createChat = async (project: string): Promise<number> => (await call<{ chat: number }>('POST', '/api/v1/chats', { project }, false, TIMEOUT_MS)).chat;

/** The owner goes back to the earlier chat `chat` (of any project): new words go into it from now on. */
export const openChat = async (chat: number): Promise<void> => void (await call<{ chat: number }>('POST', `/api/v1/chats/${chat}/open`, undefined, false, TIMEOUT_MS));

/** The model the chat's words are read with (`undefined`: the project's default). */
export const setChatModel = async (chat: number, model?: string): Promise<void> => void (await call<unknown>('PATCH', `/api/v1/chats/${chat}`, { model: model ?? null }, false, TIMEOUT_MS));

/** The owner saw these exchanges of the chat. */
export const readChat = async (chat: number, ids: number[]): Promise<void> => void (await call<unknown>('POST', `/api/v1/chats/${chat}/read`, { ids }, false, TIMEOUT_MS));

/** The owner stops Seismic's wait on `card` after the exchange of the chat ("Stop waiting"); false when it no longer waits. */
export const stopWaiting = async (chat: number, exchange: number, card: string): Promise<boolean> =>
  (await call<{ stopped: boolean }>('POST', `/api/v1/chats/${chat}/exchanges/${exchange}/unwait`, { card }, false, TIMEOUT_MS)).stopped;

/** The chat the owner talked in last on the project, and when; `null` while nothing was said in any. */
export const getRecentChat = async (project: string): Promise<{ id: number; at: string } | null> =>
  (await call<{ chat: { id: number; at: string } | null }>('GET', `/api/v1/chats/recent?project=${encodeURIComponent(project)}`, undefined, false, TIMEOUT_MS)).chat;

/** "Open on the computer" on a file of the card's work, or with `show` "Show in folder"; only the machine Seismic runs on may. */
export const openCardFile = (id: string, file: string, show = false): Promise<void> => call<void>('POST', `${getCardById(id)}/open`, { file, ...(show ? { show } : {}) }, false, TIMEOUT_MS);

/** "Make it a card": a looked-up thread moves onto a Question card, which comes back. */
export const makeThreadCard = async (thread: number): Promise<Item> => (await call<{ card: Item }>('POST', `/api/v1/threads/${thread}/card`, undefined, false, TIMEOUT_MS)).card;

/** Opens an answer's file with the system's app, or without `file` the thread's directory; only the machine Seismic runs on may. */
export const openAnswerFile = (thread: number, file?: string): Promise<void> => call<void>('POST', `/api/v1/threads/${thread}/open`, file === undefined ? {} : { file }, false, TIMEOUT_MS);

/** A rule of the owner's on the shown project, active at once, or with `target` one for that repository's CLAUDE.md. */
export const addPreference = (text: string, target?: string): Promise<void> =>
  call<void>('POST', '/api/v1/preferences', { project: shownProject(), text, ...(target ? { target } : {}) }, false, TIMEOUT_MS);

/** Changes a preference, or deletes it with `null`. */
export const setPreference = (id: number, text: string | null): Promise<void> =>
  text === null ? call<void>('DELETE', `/api/v1/preferences/${id}`, undefined, false, TIMEOUT_MS) : call<void>('PATCH', `/api/v1/preferences/${id}`, { text }, false, TIMEOUT_MS);

/** Accepts a proposed rule, in the owner's words and for the place they chose (a repository, `null` for the preferences) when they changed these. */
export const acceptProposal = (id: number, text?: string, target?: string | null): Promise<void> =>
  call<void>('POST', `/api/v1/preferences/${id}/accept`, { ...(text === undefined ? {} : { text }), ...(target === undefined ? {} : { target }) }, false, TIMEOUT_MS);

/** Rejects a proposed rule. */
export const rejectProposal = (id: number): Promise<void> => call<void>('POST', `/api/v1/preferences/${id}/reject`, undefined, false, TIMEOUT_MS);

/** Takes a setting the work retrospective proposed, as it is or with the owner's `value`: on this machine, or into the repository for everyone. */
export const takeSetting = (id: number, where: 'machine' | 'repository', value?: string | string[]): Promise<void> =>
  call<void>('POST', `/api/v1/setting-proposals/${id}/take`, { where, ...(value === undefined ? {} : { value }) }, false, TIMEOUT_MS);

/** Rejects a setting the work retrospective proposed. */
export const rejectSetting = (id: number): Promise<void> => call<void>('POST', `/api/v1/setting-proposals/${id}/reject`, undefined, false, TIMEOUT_MS);

/** The project's archive, the most recently archived first (the shown project's without `project`). */
export const getArchivedCards = async (project = shownProject()): Promise<Item[]> =>
  (await call<{ cards: Item[] }>('GET', `/api/v1/projects/${encodeURIComponent(project)}/cards/archive`, undefined, false, TIMEOUT_MS)).cards;

/** Archives every finished card of the owner's on the shown project. */
export const archiveDoneCards = (): Promise<{ ids: string[] }> =>
  call<{ ids: string[] }>('POST', `/api/v1/projects/${encodeURIComponent(shownProject())}/cards/archive`, undefined, false, TIMEOUT_MS);

/** Pauses the agents at work on a project; cards the Koordinator lets start there wait until they resume. */
export const pauseProject = (project: string): Promise<void> => call<void>('POST', `/api/v1/projects/${encodeURIComponent(project)}/pause`, undefined, false, TIMEOUT_MS);

/** Resumes a project's paused agents, and the cards waiting for that start. */
export const resumeProject = (project: string): Promise<void> => call<void>('POST', `/api/v1/projects/${encodeURIComponent(project)}/resume`, undefined, false, TIMEOUT_MS);

/** Has the restart of the shown project's repositories' agents that waits for them go ahead at once. */
export const restartProject = (): Promise<{ restarting: boolean }> =>
  call<{ restarting: boolean }>('POST', `/api/v1/projects/${encodeURIComponent(shownProject())}/restart`, undefined, false, TIMEOUT_MS);

/** "Archive project": the project leaves the configuration and stops, its cards kept. */
export const archiveProject = (project: string): Promise<ConfigSaved> => call<ConfigSaved>('POST', `/api/v1/projects/${encodeURIComponent(project)}/archive`, undefined, false, TIMEOUT_MS);

/** Shares outdated pages again on the shown project, the newest demos first: `count` of them, or all with null. */
export const reshare = (count: number | null, tags = false): Promise<void> =>
  call<void>('POST', `/api/v1/projects/${encodeURIComponent(shownProject())}/reshare`, { count, ...(tags ? { tags } : {}) }, false, TIMEOUT_MS);

/** The owner stops the sharing again under way. */
export const stopReshare = (): Promise<void> => call<void>('POST', `/api/v1/projects/${encodeURIComponent(shownProject())}/reshare/stop`, undefined, false, TIMEOUT_MS);

/** "Ausblenden": puts away what the finished run says, and the notice of outdated pages until a newer change. */
export const dismissReshare = (): Promise<void> => call<void>('DELETE', `/api/v1/projects/${encodeURIComponent(shownProject())}/reshare`, undefined, false, TIMEOUT_MS);

/** The access settings: in full on this machine, only the host's name elsewhere. */
export const getAccess = async (): Promise<AccessView | AwayView> => (await call<{ access: AccessView | AwayView }>('GET', '/api/v1/access', undefined, false, TIMEOUT_MS)).access;

/** Saves who may reach this Seismic from other devices (from this machine only). */
export const saveAccess = async (remote: RemoteSetting | null): Promise<AccessView> =>
  (await call<{ access: AccessView }>('PUT', '/api/v1/access', { remote }, false, TIMEOUT_MS)).access;

/** Opens a pairing for a new device (from this machine only). */
export const pairDevice = async (): Promise<Pairing> => (await call<{ pairing: Pairing }>('POST', '/api/v1/access/pairings', undefined, false, TIMEOUT_MS)).pairing;

/** Removes a paired device (from this machine only). */
export const removeDevice = (id: string): Promise<{ removed: boolean }> =>
  call<{ removed: boolean }>('DELETE', `/api/v1/access/devices/${encodeURIComponent(id)}`, undefined, false, TIMEOUT_MS);

/** What the configuration as saved amounts to, and what is wrong with it: it reads every repository, so it comes after the configuration. */
export const getConfigurationCheck = async (): Promise<ConfigChecked> =>
  (await call<{ checked: ConfigChecked }>('GET', '/api/v1/configuration/check', undefined, false, TIMEOUT_MS)).checked;

/** What a list of projects amounts to, without saving it. */
export const checkConfiguration = async (projects: ProjectConfig[]): Promise<ConfigChecked> =>
  (await call<{ checked: ConfigChecked }>('POST', '/api/v1/configuration/check', projects, false, TIMEOUT_MS)).checked;

/** "Try again": the running projects take the saved configuration over again. */
export const retryConfiguration = (): Promise<void> => call<void>('POST', '/api/v1/configuration/retry', undefined, false, TIMEOUT_MS);

/** "Take over into the repository for everyone": the repository's settings for this machine into its settings file (`.seismic/settings.json`, else `.obeya/`). */
export const shareSettings = async (path: string, direct = false): Promise<SettingsShared> =>
  (await call<{ shared: SettingsShared }>('POST', '/api/v1/configuration/share-settings', { path, direct }, false, TIMEOUT_MS)).shared;

/** The owner confirms the repository's commands the dialog showed them (the groups `held` of `now`): they count from now on. */
export const trustCommands = (path: string, trust: RepoTrust): Promise<void> =>
  call<void>('POST', '/api/v1/configuration/trust', { path, seen: trust.now, held: trust.held }, false, TIMEOUT_MS);

/** Every response the owner gave on agents' work, on every project. */
export const getAllFeedback = async (): Promise<Feedback[]> => (await call<{ feedback: Feedback[] }>('GET', '/api/v1/feedback', undefined, false, TIMEOUT_MS)).feedback;

/** The harnesses connected and those of them that are ready now. */
export const getHarnessAvailability = async (): Promise<HarnessAvailability> =>
  (await call<{ availability: HarnessAvailability }>('GET', '/api/v1/harnesses/availability', undefined, false, TIMEOUT_MS)).availability;

/** The harnesses connected on this machine. */
export const getHarnesses = async (): Promise<Harness[]> => (await call<{ harnesses: Harness[] }>('GET', '/api/v1/harnesses', undefined, false, TIMEOUT_MS)).harnesses;

/** Connects or disconnects a harness; answers the connected ones as they then read, and lets what shows the agents' models read them again. */
export const setHarness = async (harness: Harness, connected: boolean): Promise<Harness[]> => {
  const { harnesses } = await call<{ harnesses: Harness[] }>('PUT', '/api/v1/harnesses', { harness, connected }, false, TIMEOUT_MS);
  agentSettingsSaved();
  return harnesses;
};

/** A project's own settings, and Configuration's models they fall back on (the shown project's without `project`). */
export const getProjectSettings = async (project = shownProject()): Promise<ProjectSettingsView> =>
  (await call<{ projectSettings: ProjectSettingsView }>('GET', `/api/v1/projects/${encodeURIComponent(project)}/settings`, undefined, false, TIMEOUT_MS)).projectSettings;

/** Saves some of a project's own settings (`{ agents }`, `{ suggest }` …) into the configuration; what shows the agents' models reads them again. */
export const saveProjectSettings = async (project: string, settings: ProjectSettings): Promise<ProjectSettingsView> => {
  const { projectSettings } = await call<{ projectSettings: ProjectSettingsView }>('PUT', `/api/v1/projects/${encodeURIComponent(project)}/settings`, settings, false, TIMEOUT_MS);
  agentSettingsSaved();
  return projectSettings;
};

/** The owner adds a card to the shown project. */
export const createCard = async (card: NewCard): Promise<Item> =>
  (await call<{ card: Item }>('POST', `/api/v1/projects/${encodeURIComponent(shownProject())}/cards`, card, false, TIMEOUT_MS)).card;

const projectUrl = (project: string, path: string): string => `/api/v1/projects/${encodeURIComponent(project)}${path}`;

/** A project's repositories as configured, with their check, for its settings sheet. */
export const getProjectRepos = async (project: string): Promise<ProjectReposView> =>
  (await call<{ projectRepos: ProjectReposView }>('GET', projectUrl(project, '/repos'), undefined, false, TIMEOUT_MS)).projectRepos;

/** Saves one repository's entry (named by its path) from the settings sheet; it applies at once. */
export const saveProjectRepo = async (project: string, repo: RepoConfig): Promise<ProjectReposView> =>
  (await call<{ projectRepos: ProjectReposView }>('PUT', projectUrl(project, '/repos'), repo, false, TIMEOUT_MS)).projectRepos;

/** A project's demo site as it stands (null when none is chosen). */
export const getProjectDemoSite = async (project: string): Promise<ProjectDemoSiteState | null> =>
  (await call<{ demoSite: ProjectDemoSiteState | null }>('GET', projectUrl(project, '/demo-site'), undefined, false, TIMEOUT_MS)).demoSite;

/** "Initialize": the project's path on the site, with the empty overview, deployed. */
export const initializeProjectDemoSite = async (project: string, url: string, path: string): Promise<ProjectDemoSiteState | null> =>
  (await call<{ demoSite: ProjectDemoSiteState | null }>('POST', projectUrl(project, '/demo-site/init'), { url, path }, false, TIMEOUT_MS)).demoSite;

/** The card that writes a repository's settings for everyone, on the project it belongs to (not necessarily the shown one). */
export const createAdapterSetupCard = async (project: string, repo: string): Promise<Item> =>
  (await call<{ card: Item }>('POST', projectUrl(project, '/adapter-setup'), { repo }, false, TIMEOUT_MS)).card;

/** The card that prepares a plan document in one of the project's repositories. */
export const preparePlanDocument = async (project: string, repo: string, file: string): Promise<Item> =>
  (await call<{ card: Item }>('POST', projectUrl(project, '/plan-docs'), { repo, file }, false, TIMEOUT_MS)).card;

/** The note on a repository's plan directory stays where the owner put it (its top left). */
export const movePlanDirectoryNote = async (repo: string, to: { x: number; y: number }): Promise<void> =>
  void (await call<void>('PATCH', projectUrl(shownProject(), `/repos/${encodeURIComponent(repo)}/plan-dir`), to, false, TIMEOUT_MS));

/** The setup assistant's list: what Seismic needs on this machine; `sections`: only those, all where left out. */
export const getMachine = async (sections?: readonly MachineSectionId[]): Promise<MachineView> =>
  (await call<{ machine: MachineView }>('GET', `/api/v1/machine${sections ? `?sections=${sections.join(',')}` : ''}`, undefined, false, TIMEOUT_MS)).machine;

export const installMachineItem = async (section: MachineSectionId, id: MachineItem['id']): Promise<MachineView> =>
  (await call<{ machine: MachineView }>('POST', '/api/v1/machine/install', { section, id }, false, TIMEOUT_MS)).machine;

/** Opens a terminal that logs in (`token`: Claude's `claude setup-token`); `opened: false` where Seismic found none. */
export const loginMachineItem = async (section: MachineSectionId, id: MachineItem['id'], token?: boolean): Promise<{ opened: boolean; command: string }> =>
  (await call<{ login: { opened: boolean; command: string } }>('POST', '/api/v1/machine/login', { section, id, ...(token ? { token } : {}) }, false, TIMEOUT_MS)).login;

export async function interactiveClaudeLogin(action: 'start' | 'status' | 'input' | 'stop', { input, token, sessionId }: { input?: string; token?: boolean; sessionId?: string }): Promise<ClaudeLoginView> {
  const path = '/api/v1/machine/claude-login';
  if (action === 'status') {
    const query = new URLSearchParams(sessionId ? { sessionId } : { token: token ? '1' : '0' });
    return (await call<{ login: ClaudeLoginView }>('GET', `${path}?${query}`, undefined, false, TIMEOUT_MS)).login;
  }
  return (await call<{ login: ClaudeLoginView }>('POST', path, { action, input, token, sessionId }, false, TIMEOUT_MS)).login;
}

/** The token from `claude setup-token`, for the sessions that run on a token. */
export const saveMachineToken = async (input: { token?: string; sessionId?: string }): Promise<void> =>
  void (await call<void>('POST', '/api/v1/machine/token', input, false, TIMEOUT_MS));

export const saveGitIdentity = async (name: string, email: string): Promise<MachineView> =>
  (await call<{ machine: MachineView }>('POST', '/api/v1/machine/identity', { name, email }, false, TIMEOUT_MS)).machine;

/** A folder from the system's dialog; null when cancelled. */
export const pickFolder = async (prompt: string): Promise<{ path: string | null }> =>
  call<{ path: string | null }>('POST', '/api/v1/machine/pick', { prompt }, false, TIMEOUT_MS);

/** What a folder is for the first project. */
export const checkSetupFolder = async (path: string): Promise<SetupFolder> =>
  (await call<{ folder: SetupFolder }>('POST', '/api/v1/machine/folder', { path }, false, TIMEOUT_MS)).folder;

/** Whether the repository named for a clone can be read from here. */
export const checkSetupRepository = async (clone: string): Promise<SetupRepoCheck> =>
  (await call<{ repository: SetupRepoCheck }>('POST', '/api/v1/machine/repository', { clone }, false, TIMEOUT_MS)).repository;

export const previewGitSetup = async (path: string): Promise<GitSetupPreview> =>
  (await call<{ preview: GitSetupPreview }>('POST', '/api/v1/machine/git-preview', { path }, false, TIMEOUT_MS)).preview;

export const setUpGit = async (path: string): Promise<{ branch: string }> =>
  call<{ branch: string }>('POST', '/api/v1/machine/git', { path }, false, TIMEOUT_MS);

/** The first project from a folder (saved at once) or a clone (the view follows it). */
export const createFirstProject = async (input: ({ path: string; git?: false } | { clone: string; into: string }) & { agents?: string[] }): Promise<FirstProject | MachineView> => {
  const made = await call<{ firstProject: FirstProject } | { machine: MachineView }>('POST', '/api/v1/machine/first-project', input, false, TIMEOUT_MS);
  return 'firstProject' in made ? made.firstProject : made.machine;
};

export const getVoiceSetup = async (): Promise<VoiceSetupView> =>
  (await call<{ voiceSetup: VoiceSetupView }>('GET', '/api/v1/voice-setup', undefined, false, TIMEOUT_MS)).voiceSetup;

export const installVoice = async (): Promise<VoiceSetupView> =>
  (await call<{ voiceSetup: VoiceSetupView }>('POST', '/api/v1/voice-setup/install', undefined, false, TIMEOUT_MS)).voiceSetup;

export const measureVoice = async (): Promise<VoiceSetupView> =>
  (await call<{ voiceSetup: VoiceSetupView }>('POST', '/api/v1/voice-setup/measure', undefined, false, TIMEOUT_MS)).voiceSetup;

/** Tests a cloud service with the check's sentence and hears through it from then on; a key left out keeps the saved one. */
export const chooseCloudVoice = async (service: { preset: CloudPreset; baseUrl?: string; model?: string; key?: string }): Promise<VoiceSetupView> =>
  (await call<{ voiceSetup: VoiceSetupView }>('PUT', '/api/v1/voice-setup/cloud', service, false, TIMEOUT_MS)).voiceSetup;

export const chooseLocalVoice = async (): Promise<VoiceSetupView> =>
  (await call<{ voiceSetup: VoiceSetupView }>('DELETE', '/api/v1/voice-setup/cloud', undefined, false, TIMEOUT_MS)).voiceSetup;

export const checkDemoVoice = async (settings: DemoSettings): Promise<DemoVoiceCheck> =>
  (await call<{ check: DemoVoiceCheck }>('POST', '/api/v1/demo-settings/check', settings, false, TIMEOUT_MS)).check;

export const setUpDemo = async (settings: DemoSettings): Promise<SetupCheck> =>
  (await call<{ setup: SetupCheck }>('POST', '/api/v1/demo-settings/setup', settings, false, TIMEOUT_MS)).setup;

export const installDemoVoice = async (settings: DemoSettings): Promise<DemoSettingsView> =>
  (await call<{ demoSettings: DemoSettingsView }>('POST', '/api/v1/demo-settings/install', settings, false, TIMEOUT_MS)).demoSettings;

/** One sentence in the voice, as a WAV to play. */
export const getDemoVoiceSample = async (settings: DemoSettings, sampleText?: string): Promise<Blob> =>
  (await send('POST', '/api/v1/demo-settings/sample', { ...settings, ...(sampleText ? { sampleText } : {}) })).blob();

/** This machine's demo sites: listed, added (once a publish there went through), connected by code, removed. */
export const getDemoSites = async (): Promise<DemoSitesView> =>
  (await call<{ demoSites: DemoSitesView }>('GET', '/api/v1/demo-sites', undefined, false, TIMEOUT_MS)).demoSites;

export const addDemoSite = async (input: AddSiteInput): Promise<DemoSitesView> =>
  (await call<{ demoSites: DemoSitesView }>('POST', '/api/v1/demo-sites', input, false, TIMEOUT_MS)).demoSites;

export const markDemoSitesSeen = async (): Promise<DemoSitesView> =>
  (await call<{ demoSites: DemoSitesView }>('POST', '/api/v1/demo-sites/seen', undefined, false, TIMEOUT_MS)).demoSites;

export const connectDemoSite = async (code: string): Promise<DemoSitesView> =>
  (await call<{ demoSites: DemoSitesView }>('POST', '/api/v1/demo-sites/connect', { code }, false, TIMEOUT_MS)).demoSites;

export const getDemoSiteCode = async (url: string): Promise<{ code: string }> =>
  call<{ code: string }>('GET', `/api/v1/demo-sites/code?url=${encodeURIComponent(url)}`, undefined, false, TIMEOUT_MS);

export const removeDemoSite = async (url: string): Promise<DemoSitesView> =>
  (await call<{ demoSites: DemoSitesView }>('DELETE', `/api/v1/demo-sites?url=${encodeURIComponent(url)}`, undefined, false, TIMEOUT_MS)).demoSites;

export const getGithubRepos = async (): Promise<GithubRepoList> =>
  (await call<{ repos: GithubRepoList }>('GET', '/api/v1/demo-sites/github/repos', undefined, false, TIMEOUT_MS)).repos;

export const getGithubRepo = async (repo: string, folder: string): Promise<GithubRepoView> =>
  (await call<{ repo: GithubRepoView }>('GET', `/api/v1/demo-sites/github/repo?repo=${encodeURIComponent(repo)}&folder=${encodeURIComponent(folder)}`, undefined, false, TIMEOUT_MS)).repo;

export const setDemoSiteMode = async (url: string, mode: 'direct' | 'pr'): Promise<DemoSitesView> =>
  (await call<{ demoSites: DemoSitesView }>('POST', '/api/v1/demo-sites/mode', { url, mode }, false, TIMEOUT_MS)).demoSites;

/** What the Developer section may do in this Seismic. */
export const getServer = async (): Promise<DeveloperView> =>
  (await call<{ server: DeveloperView }>('GET', '/api/v1/server', undefined, false, TIMEOUT_MS)).server;

/** Restarts Seismic, or installs its dependencies again and restarts it, once no worker is in the middle of a turn. */
export const requestServerRestart = async (what: 'restart' | 'rebuild'): Promise<{ requested: string }> =>
  call<{ requested: string }>('POST', `/api/v1/server/${what}`, undefined, false, TIMEOUT_MS);

/** Has a restart that waits for workers go ahead now; false when none waits. */
export const runWaitingRestart = async (): Promise<{ restarting: boolean }> =>
  call<{ restarting: boolean }>('POST', '/api/v1/server/restart/now', undefined, false, TIMEOUT_MS);

/** Installs the newer version of the app once the workers paused, as a restart waits for them. */
export const installAppUpdate = async (): Promise<{ updating: boolean }> =>
  call<{ updating: boolean }>('POST', '/api/v1/desktop-app/update/install', undefined, false, TIMEOUT_MS);

/** Fast-forwards the checkout Seismic runs from to its upstream; Seismic then restarts with the new code once the workers paused. */
export const pullSource = async (): Promise<{ source: SourceUpdate | null }> =>
  call<{ source: SourceUpdate | null }>('POST', '/api/v1/source/pull', undefined, false, TIMEOUT_MS);

/** The card's events, oldest first. */
export const getCardEvents = async (id: string): Promise<CardEvent[]> => (await call<{ events: CardEvent[] }>('GET', `${getCardById(id)}/events`, undefined, false, TIMEOUT_MS)).events;

/** The owner's response on the card's approved work at `handover`; given again, it replaces the answer. */
export const giveFeedback = async (id: string, handover: number, answer: FeedbackAnswer): Promise<Feedback> =>
  (await call<{ feedback: Feedback }>('POST', `${getCardById(id)}/feedback`, { handover, answer }, false, TIMEOUT_MS)).feedback;

/** The skills the owner can ask the card's agent for by `/name`. */
export const getCardSkills = async (id: string): Promise<Skill[]> => (await call<{ skills: Skill[] }>('GET', `${getCardById(id)}/skills`, undefined, false, TIMEOUT_MS)).skills;

/** Whether the app in the card's workstation answers now. */
export const getCardAppUp = async (id: string): Promise<boolean> => (await call<{ up: boolean }>('GET', `${getCardById(id)}/app`, undefined, false, TIMEOUT_MS)).up;

/** What the card's work changes (null: nothing to read, no workstation and not landed); `full`: with the diff itself. */
export const getCardDiff = async (id: string, full = false): Promise<CardDiff | null> =>
  (await call<{ diff: CardDiff | null }>('GET', `${getCardById(id)}/diff${full ? '?full' : ''}`, undefined, false, TIMEOUT_MS)).diff;

/** One file of the card's change as it was and as it is (null where none is to show), for a diff to expand the lines around its hunks. */
export const getCardFileVersions = async (id: string, path: string): Promise<{ old: string | null; new: string | null } | null> =>
  (await call<{ versions: { old: string | null; new: string | null } | null }>('GET', `${getCardById(id)}/versions?path=${encodeURIComponent(path)}`, undefined, false, TIMEOUT_MS)).versions;

/** Whether both versions of a changed file are there to show, without carrying them. */
export async function hasCardFileVersions(id: string, path: string): Promise<boolean> {
  const { versions } = await call<{ versions: { old: boolean; new: boolean } | null }>('GET', `${getCardById(id)}/versions?probe&path=${encodeURIComponent(path)}`, undefined, false, TIMEOUT_MS);
  return !!versions && versions.old && versions.new;
}

/** A plan's plan doc as written. */
export const getPlanDoc = async (id: string): Promise<{ file: string; markdown: string }> =>
  (await call<{ plan: { file: string; markdown: string } }>('GET', `${getCardById(id)}/plan`, undefined, false, TIMEOUT_MS)).plan;

/** A plan's decisions and the idea it came from. */
export const getPlanHistory = async (id: string): Promise<PlanHistory> => (await call<{ history: PlanHistory }>('GET', `${getCardById(id)}/history`, undefined, false, TIMEOUT_MS)).history;

/** A new group with the cards in it (a name a group has already puts them into that one); `hue` the colour. */
export const createGroup = async (name: string, cards: string[], hue?: number): Promise<Group> =>
  (await call<{ group: Group }>('POST', '/api/v1/groups', { name, cards, ...(hue === undefined ? {} : { hue }) }, false, TIMEOUT_MS)).group;

/** Ends the group: its cards belong to none. Answers with what brings it back. */
export const endGroup = (group: string) => call<{ group: Group; cards: string[] }>('DELETE', `/api/v1/groups/${encodeURIComponent(group)}`, undefined, false, TIMEOUT_MS);

/** Puts the cards into the group, or with `null` into none. */
export const assignCards = (cards: string[], group: string | null): Promise<void> =>
  call<void>('POST', group === null ? '/api/v1/cards/ungroup' : `/api/v1/groups/${encodeURIComponent(group)}/cards`, { cards }, false, TIMEOUT_MS);

/** A new canvas on the shown project, last in its order. */
export const createCanvas = async (name: string, icon?: string): Promise<Canvas> =>
  (await call<{ canvas: Canvas }>('POST', '/api/v1/canvases', { project: shownProject(), name, ...(icon ? { icon } : {}) }, false, TIMEOUT_MS)).canvas;

/** The canvas renamed, given another icon (`null` takes it away) or moved in the order (`position`, from 1). */
export const updateCanvas = async (id: string, change: { name?: string; icon?: string | null; position?: number }): Promise<Canvas> =>
  (await call<{ canvas: Canvas }>('PATCH', `/api/v1/canvases/${encodeURIComponent(id)}`, change, false, TIMEOUT_MS)).canvas;

/** The canvas removed; `expected` is what the owner was told it holds, `moveTo` where its cards go. */
export const deleteCanvas = (id: string, expected: { parked: number; snoozed: number }, moveTo?: string): Promise<void> =>
  call<void>('DELETE', `/api/v1/canvases/${encodeURIComponent(id)}`, { expected, moveTo }, false, TIMEOUT_MS);

/** The cards onto the canvas. */
export const moveToCanvas = (cards: string[], canvas: string): Promise<void> => call<void>('POST', `/api/v1/canvases/${encodeURIComponent(canvas)}/cards`, { cards }, false, TIMEOUT_MS);

/** Draws or removes the owner's arrow from one card to another (`anchor`: the edges and place it was drawn at); `keepalive` for one sent as the page goes. */
export const setDependency = (from: string, to: string, { remove = false, keepalive = false, anchor }: { remove?: boolean; keepalive?: boolean; anchor?: ManualAnchor } = {}): Promise<void> =>
  remove
    ? call<void>('DELETE', `${getCardById(from)}/dependencies/${encodeURIComponent(to)}`, undefined, keepalive, TIMEOUT_MS)
    : call<void>('POST', `${getCardById(from)}/dependencies`, { to, ...(anchor ? { anchor } : {}) }, keepalive, TIMEOUT_MS);

type ModelHarness = 'codex' | 'agy';

const MODELS_KEPT_MS = 60_000;

let modelsKept: { at: number; read: Promise<Record<ModelHarness, ModelInfo[]>> } | null = null;

/**
 * The models of the harness. Every harness is read in one call and kept for a minute, so the chat
 * panel and the start menu find them there; `fresh` reads again (the settings, after a change).
 */
export function getAgentModels(harness: ModelHarness, { fresh = false }: { fresh?: boolean } = {}): Promise<ModelInfo[]> {
  if (fresh || !modelsKept || Date.now() - modelsKept.at > MODELS_KEPT_MS) {
    const read = call<{ models: Record<ModelHarness, ModelInfo[]> }>('GET', '/api/v1/agents?models=codex,agy', undefined, false, TIMEOUT_MS).then((answer) => answer.models);
    const kept = { at: Date.now(), read };
    modelsKept = kept;
    read.catch(() => void (modelsKept === kept && (modelsKept = null)));
  }
  return modelsKept!.read.then((models) => models[harness]);
}

/** The URL under a card of an action: its name in kebab-case (`startAt` is `start-at`), but for the code review's. */
const actionPath = (a: CardAction): string =>
  a.action === 'stopCodeReview' ? '/code-review/stop'
  : a.action === 'skipCodeReview' ? '/code-review/skip'
  : a.action === 'reopenReviewItem' ? `/code-review/items/${a.number}/reopen`
  : a.action === 'share' || a.action === 'unshare' ? '/share'
  : `/${a.action.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

/**
 * An action on the card, sent to its URL (`/api/v1/cards/:cardId/…`, `POST` but for `unshare`'s
 * `DELETE`); the card is shown as it comes back. `keepalive` for one sent as the page goes.
 */
export async function actCard(id: string, a: CardAction, keepalive = false): Promise<void> {
  switch (a.action) {
    case 'start':
    case 'force': return void (await startCardAgent(id, { ...(a.agent ? { agent: a.agent } : {}), skipWaitForCards: a.action === 'force' }));
    case 'stop': return void (await stopCardAgent(id));
    case 'approve': return void (await approveCard(id, { direct: !!a.direct }));
    case 'dequeue': return void (await dequeueCard(id));
    case 'message': return void (await sendCardMessage(id, a, keepalive));
    case 'answer': return void (await answerCard(id, a, keepalive));
    case 'pause': return void (await pauseCard(id, { safePoint: !!a.safePoint }));
    case 'resume': return void (await resumeCard(id));
    case 'snooze': return void (await snoozeCard(id, a.until));
    case 'wake': return void (await wakeCard(id));
    case 'startAt': return void (await setCardStartAt(id, a.at));
    default: {
      const { action, ...body } = a;
      return void (await writeCard(id, action === 'unshare' ? 'DELETE' : 'POST', actionPath(a), body, { keepalive }));
    }
  }
}

/** The ids of the hints the owner has seen. Throws when the server cannot say: hints then do not show. */
export const getSeenHints = async (): Promise<string[]> => (await call<{ hints: string[] }>('GET', '/api/v1/hints', undefined, false, 3000)).hints;

/** Records that the hint `id` has been seen. */
export const markHintSeen = (id: string) => call<{ seen: string }>('PUT', `/api/v1/hints/${encodeURIComponent(id)}`, undefined, true, TIMEOUT_MS);

/** Brings every hint back: none counts as seen. */
export const resetHints = () => call<{ reset: number }>('DELETE', '/api/v1/hints', undefined, false, TIMEOUT_MS);
