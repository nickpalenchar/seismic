import type { Item } from '../../../../../core/types';
import { singleton } from '../../../../lib/singleton';
import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/** The card that writes a repository's settings (`{ repo }`), made once while it is open; answers `{ card }`. */
export class ProjectAdapterSetup extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/adapter-setup';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => {
    const project = await this.projectService.getProjectRuntime(request.params.projectId!);
    return { card: project.adapterSetupCard(String(((await request.json()) as { repo?: unknown }).repo)) };
  };
}
