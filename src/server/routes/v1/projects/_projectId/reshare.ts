import { BadRequest } from '../../../../board';
import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/**
 * Shares outdated pages again, the newest demos first: `POST` with `{ count, tags? }` (`count` a
 * positive number, or `null` for all); `DELETE` dismisses the offer.
 */
export class Reshare extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/reshare';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<void> => {
    const project = await this.projectService.getProjectRuntime(request.params.projectId!);
    const { count, tags } = await this.bodyOf(request);
    if (count != null && !(typeof count === 'number' && Number.isInteger(count) && count > 0)) throw new BadRequest('invalid', 'count must be a positive integer or null');
    project.sharing.reshareMany((count as number | null | undefined) ?? null, tags === true);
  };

  override DELETE = async (request: RouteRequest): Promise<void> => {
    (await this.projectService.getProjectRuntime(request.params.projectId!)).sharing.dismissResharing();
  };
}
