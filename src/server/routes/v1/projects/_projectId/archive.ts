import type { ConfigSaved } from '../../../../../core/types';
import { ConfigurationService } from '../../../../services/configurationService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/**
 * "Archive project" from its settings sheet: the project leaves the configuration and stops; its
 * cards stay in the database and come back when a project of its name serves its repository again.
 * Answered with what came of the save.
 */
export class ArchiveProject extends HttpRoute {
  readonly path = '/api/v1/projects/:projectId/archive';

  constructor(private readonly configurationService = singleton(ConfigurationService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<ConfigSaved> => (await this.configurationService.getConfig()).archiveProject(request.params.projectId!);
}
