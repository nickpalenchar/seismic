import type { ProjectSnapshot } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { ProjectService } from '../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** One running project as the page shows it: its cards, canvases, groups, chats and the rest (`{ project }`). */
export class Project extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ project: ProjectSnapshot }> => ({
    project: (await this.projectService.getProjectRuntime(request.params.projectId!)).board.snapshot(),
  });
}
