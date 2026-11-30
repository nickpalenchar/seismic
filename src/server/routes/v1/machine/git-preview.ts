import type { GitSetupPreview } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** What making a folder a git repository would write (`{ path }`); answers `{ preview }`. */
export class MachineGitPreview extends HttpRoute {
  readonly path = '/api/v1/machine/git-preview';

  constructor(private readonly machineService = singleton(MachineService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ preview: GitSetupPreview }> => ({ preview: await this.machineService.previewGit(await request.json()) });
}
