import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** The owner rejects a proposed rule. */
export class RejectPreference extends HttpRoute {
  readonly path = '/api/v1/preferences/:preferenceId/reject';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<void> => {
    const { project, preference } = await this.projectService.getProjectRuntimeForPreference(request.params.preferenceId!);
    project.rejectRule(preference);
    project.koordinator.noticed();
  };
}
