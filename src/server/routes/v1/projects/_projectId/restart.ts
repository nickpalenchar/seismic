import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** The repositories' agents a restart waits for restart at once, cutting off those still in a turn. Answered with `{ restarting }`: false when none waited. */
export class RestartProject extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/restart';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ restarting: boolean }> => ({
    restarting: await (await this.projectService.getProjectRuntime(request.params.projectId!)).restartNow(),
  });
}
