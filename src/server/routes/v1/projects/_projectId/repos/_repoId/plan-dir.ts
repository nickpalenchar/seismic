import { singleton } from '../../../../../../lib/singleton';
import { ProjectService } from '../../../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../../../httpRoute';

/** The owner drags a repository's plan-directory note to a new place on the canvas (`{ x, y }`); answers 204. */
export class ProjectRepoPlanDirectory extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/repos/:repoId/plan-dir';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override PATCH = async (request: RouteRequest): Promise<void> => {
    const project = await this.projectService.getProjectRuntime(request.params.projectId!);
    project.board.movePlanDirNote(request.params.repoId!, await request.json());
  };
}
