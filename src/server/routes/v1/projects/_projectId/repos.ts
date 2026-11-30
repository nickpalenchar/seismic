import type { ProjectReposView } from '../../../../../core/types';
import { singleton } from '../../../../lib/singleton';
import { ConfigurationService } from '../../../../services/configurationService';
import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/**
 * The repositories of a project as the configuration holds them (`{ projectRepos }`). `PUT` saves
 * one repository's entry, which applies at once, and answers as `GET` does.
 */
export class ProjectRepos extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/repos';

  constructor(
    private readonly projectService = singleton(ProjectService),
    private readonly configurationService = singleton(ConfigurationService),
  ) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ projectRepos: ProjectReposView }> => ({
    projectRepos: await this.configurationService.getProjectRepos(await this.projectService.getProjectRuntime(request.params.projectId!)),
  });

  override PUT = async (request: RouteRequest): Promise<{ projectRepos: ProjectReposView }> => ({
    projectRepos: await this.configurationService.saveProjectRepo(await this.projectService.getProjectRuntime(request.params.projectId!), await request.json()),
  });
}
