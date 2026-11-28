import type { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/** The owner resumes the project's paused agents, and the cards waiting for that start. */
export class ResumeProject extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/resume';

  constructor(private readonly projectService: ProjectService) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<void> => {
    (await this.projectService.getProjectRuntime(request.params.projectId!)).resumeAgents();
  };
}
