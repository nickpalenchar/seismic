import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** The owner rejects a setting the work retrospective proposed. */
export class RejectSettingProposal extends HttpRoute {
  readonly path = '/api/v1/setting-proposals/:proposalId/reject';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<void> => {
    const { project, proposal } = await this.projectService.getProjectRuntimeForSettingProposal(request.params.proposalId!);
    project.rejectSetting(proposal);
    project.koordinator.noticed();
  };
}
