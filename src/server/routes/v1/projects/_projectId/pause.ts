import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/**
 * The owner pauses the project's agents: each one at work pauses at a safe point, and until they
 * resume, the cards the Koordinator lets start wait in the queue.
 */
export class PauseProject extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/pause';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<void> => {
    (await this.projectService.getProjectRuntime(request.params.projectId!)).pauseAgents();
  };
}
