import { BadRequest } from '../../../board';
import { ProjectService } from '../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';
import { singleton } from '../../../lib/singleton';

/** One preference: `PATCH` changes its text (`{ text }`), `DELETE` removes it. */
export class Preference extends HttpRoute {
  readonly path = '/api/v1/preferences/:preferenceId';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override PATCH = async (request: RouteRequest): Promise<void> => {
    const { project, preference } = await this.projectService.getProjectRuntimeForPreference(request.params.preferenceId!);
    const { text } = await this.bodyOf(request);
    if (typeof text !== 'string') throw new BadRequest('invalid', 'text must be a string');
    project.board.setPreference(preference, text);
  };

  override DELETE = async (request: RouteRequest): Promise<void> => {
    const { project, preference } = await this.projectService.getProjectRuntimeForPreference(request.params.preferenceId!);
    project.board.setPreference(preference, null);
  };
}
