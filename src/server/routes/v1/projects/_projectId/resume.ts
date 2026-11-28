import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** The owner resumes the project's paused agents, and the cards waiting for that start. */
export class ResumeProject extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/resume';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<void> => {
    (await this.projectService.getProjectRuntime(request.params.projectId!)).resumeAgents();
  };
}
