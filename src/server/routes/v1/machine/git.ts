import { singleton } from '../../../lib/singleton';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** Makes a folder a git repository (`{ path }`); answers `{ branch }`. */
export class MachineGit extends HttpRoute {
  readonly path = '/api/v1/machine/git';

  constructor(private readonly machineService = singleton(MachineService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ branch: string }> => this.machineService.setUpGit(await request.json());
}
