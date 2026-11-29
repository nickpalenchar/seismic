import type { ProjectInfo } from '../../../core/types';
import { singleton } from '../../lib/singleton';
import { ProjectService } from '../../services/projectService';
import { HttpRoute } from '../httpRoute';

/** The running projects, each as it shows itself (`{ projects }`): name, icon, whether its agents are paused. */
export class Projects extends HttpRoute {
  readonly path = '/api/v1/projects';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override GET = async (): Promise<{ projects: ProjectInfo[] }> => ({ projects: await this.projectService.getProjectInfos() });
}
