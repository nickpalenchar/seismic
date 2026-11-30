import { singleton } from '../../../lib/singleton';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** Opens the login of an item in a terminal (`{ section, id, token? }`); answers `{ login: { opened, command } }`. */
export class MachineLogin extends HttpRoute {
  readonly path = '/api/v1/machine/login';

  constructor(private readonly machineService = singleton(MachineService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ login: { opened: boolean; command: string } }> => ({ login: await this.machineService.login(await request.json()) });
}
