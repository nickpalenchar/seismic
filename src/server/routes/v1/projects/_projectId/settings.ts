import type { ProjectSettingsView } from '../../../../../core/types';
import { singleton } from '../../../../lib/singleton';
import { ConfigurationService } from '../../../../services/configurationService';
import { MachineService } from '../../../../services/machineService';
import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/**
 * A project's own settings, with the configuration's models they fall back on and the harnesses
 * connected on this machine (`{ projectSettings }`). `PUT` saves some of them (`{ agents }`,
 * `{ suggest }` …) into the configuration, applies them at once, and answers as `GET` does.
 */
export class ProjectSettings extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/settings';

  constructor(
    private readonly projectService = singleton(ProjectService),
    private readonly configurationService = singleton(ConfigurationService),
    private readonly machineService = singleton(MachineService),
  ) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ projectSettings: ProjectSettingsView }> => ({ projectSettings: await this.read(request.params.projectId!) });

  override PUT = async (request: RouteRequest): Promise<{ projectSettings: ProjectSettingsView }> => {
    const project = await this.projectService.getProjectRuntime(request.params.projectId!);
    await this.configurationService.saveProjectSettings(project, await request.json());
    return { projectSettings: await this.read(project.id) };
  };

  private async read(projectId: string): Promise<ProjectSettingsView> {
    const project = await this.projectService.getProjectRuntime(projectId);
    return this.configurationService.getProjectSettings(project, await this.machineService.findHarnesses());
  }
}
