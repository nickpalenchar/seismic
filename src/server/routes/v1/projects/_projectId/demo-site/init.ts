import type { ProjectDemoSiteState } from '../../../../../../core/types';
import { singleton } from '../../../../../lib/singleton';
import { ProjectService } from '../../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../../httpRoute';

/** "Initialize": puts the project's path (`{ url, path }`) on one of this machine's sites and deploys; answers `{ demoSite }` as it stands. */
export class ProjectDemoSiteInitialization extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/demo-site/init';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ demoSite: ProjectDemoSiteState | null }> => {
    const project = await this.projectService.getProjectRuntime(request.params.projectId!);
    return { demoSite: project.initSite(await request.json()) ?? null };
  };
}
