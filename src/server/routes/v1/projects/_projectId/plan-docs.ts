import type { Item } from '../../../../../core/types';
import { singleton } from '../../../../lib/singleton';
import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/** The card that prepares a plan document (`{ repo, file }`) in one of the project's repositories; answers `{ card }`. */
export class ProjectPlanDocuments extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/plan-docs';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => {
    const project = await this.projectService.getProjectRuntime(request.params.projectId!);
    const { repo, file } = ((await request.json()) ?? {}) as { repo?: unknown; file?: unknown };
    return { card: project.preparePlanDoc(String(repo), String(file)) };
  };
}
