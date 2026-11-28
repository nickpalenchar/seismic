import { BadRequest } from '../../board';
import { ProjectService } from '../../services/projectService';
import { HttpRoute, type RouteRequest } from '../httpRoute';
import { singleton } from '../../lib/singleton';

/**
 * A rule of the owner's, active at once (`{ project, text, target? }`), or with `target` one for that
 * repository's CLAUDE.md.
 */
export class Preferences extends HttpRoute {
  readonly path = '/api/v1/preferences';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<void> => {
    const { project, text, target } = await this.bodyOf(request);
    if (typeof text !== 'string') throw new BadRequest('invalid', 'text must be a string');
    if (target !== undefined && typeof target !== 'string') throw new BadRequest('invalid', 'target must be a repository');
    (await this.projectService.getProjectRuntime(typeof project === 'string' ? project : null)).remember(text, target ? { repos: [target] } : {});
  };
}
