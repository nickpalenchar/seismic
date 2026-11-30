import type { Item, NewCard } from '../../../../../core/types';
import { singleton } from '../../../../lib/singleton';
import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/** The owner adds a card to the project (`NewCard`: title, position, canvas, group, images …); answers `{ card }`. */
export class ProjectCards extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/cards';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => {
    const project = await this.projectService.getProjectRuntime(request.params.projectId!);
    return { card: project.board.create((await request.json()) as NewCard, undefined, 'owner') };
  };
}
