import type { ProjectDemoSiteState } from '../../../../../core/types';
import { singleton } from '../../../../lib/singleton';
import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/** The demo site the project shares its demos on, with its initialization under way or failed (`{ demoSite }`, null when none is chosen). */
export class ProjectDemoSite extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/demo-site';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ demoSite: ProjectDemoSiteState | null }> => ({
    demoSite: (await this.projectService.getProjectRuntime(request.params.projectId!)).siteState() ?? null,
  });
}
