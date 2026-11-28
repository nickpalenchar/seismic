import type { Item } from '../../../../../../core/types';
import { ProjectService } from '../../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../../httpRoute';
import { singleton } from '../../../../../lib/singleton';

/** The project's archive: `GET` lists its cards, the most recently archived first (`{ cards }`); `POST` archives every finished card of the owner's (`{ ids }`). */
export class ProjectCardsArchive extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/cards/archive';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ cards: Item[] }> => ({
    cards: (await this.projectService.getProjectRuntime(request.params.projectId!)).board.archived(),
  });

  override POST = async (request: RouteRequest): Promise<{ ids: string[] }> => ({
    ids: (await this.projectService.getProjectRuntime(request.params.projectId!)).board.archiveDone(),
  });
}
