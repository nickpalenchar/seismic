import { Forbidden } from '../../../../forbidden';
import { ApiRequestService } from '../../../../services/apiRequestService';
import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/**
 * "Show in folder", or a click on an answer's file (`{ file? }`): opened with the system's app on
 * this machine. Only a caller on this machine may ask for it.
 */
export class OpenThread extends HttpRoute {
  readonly path = '/api/v1/threads/:threadId/open';

  constructor(
    private readonly projectService = singleton(ProjectService),
    private readonly apiRequestService = singleton(ApiRequestService),
  ) {
    super();
  }

  override POST = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<void> => {
    if (!this.apiRequestService.isCallerLocal(request, server)) throw new Forbidden('onlyHere', 'only on the machine Seismic runs on');
    const { project, thread } = await this.projectService.getProjectRuntimeForThread(request.params.threadId!);
    const { file } = await this.bodyOf(request);
    await project.openAnswerFile(thread, file === undefined ? undefined : String(file));
  };
}
