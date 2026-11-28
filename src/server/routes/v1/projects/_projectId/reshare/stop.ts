import { ProjectService } from '../../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../../httpRoute';
import { singleton } from '../../../../../lib/singleton';

/** The owner stops the sharing again under way. */
export class StopReshare extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/reshare/stop';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<void> => {
    (await this.projectService.getProjectRuntime(request.params.projectId!)).sharing.stopResharing();
  };
}
