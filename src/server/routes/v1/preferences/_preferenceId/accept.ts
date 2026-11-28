import { BadRequest } from '../../../../board';
import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/**
 * The owner accepts a proposed rule, as it is or in their words (`{ text?, target? }`; `target`: a
 * repository for its CLAUDE.md, `null` for the preferences).
 */
export class AcceptPreference extends HttpRoute {
  readonly path = '/api/v1/preferences/:preferenceId/accept';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<void> => {
    const { project, preference } = await this.projectService.getProjectRuntimeForPreference(request.params.preferenceId!);
    const { text, target } = await this.bodyOf(request);
    if (text !== undefined && typeof text !== 'string') throw new BadRequest('invalid', 'text must be a string');
    if (target !== undefined && target !== null && typeof target !== 'string') throw new BadRequest('invalid', 'target must be a repository, or null');
    project.acceptRule(preference, text, target);
    project.koordinator.noticed();
  };
}
