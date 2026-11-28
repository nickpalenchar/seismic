import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/**
 * The owner takes a setting the work retrospective proposed (`{ where, value? }`): as it is or with
 * their `value`, on this machine (`machine`) or into the repository for everyone (`repository`).
 */
export class TakeSettingProposal extends HttpRoute {
  readonly path = '/api/v1/setting-proposals/:proposalId/take';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<void> => {
    const { project, proposal } = await this.projectService.getProjectRuntimeForSettingProposal(request.params.proposalId!);
    const { where, value } = await this.bodyOf(request);
    await project.takeSetting(proposal, where, value);
    project.koordinator.noticed();
  };
}
