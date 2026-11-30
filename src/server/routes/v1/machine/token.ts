import { singleton } from '../../../lib/singleton';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** Saves an access token (`{ token }`); answers 204. */
export class MachineToken extends HttpRoute {
  readonly path = '/api/v1/machine/token';

  constructor(private readonly machineService = singleton(MachineService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<void> => this.machineService.saveToken(await request.json());
}
