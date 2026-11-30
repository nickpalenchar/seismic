import type { MachineView } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** Sets the git identity (`{ name, email }`); answers `{ machine }`. */
export class MachineIdentity extends HttpRoute {
  readonly path = '/api/v1/machine/identity';

  constructor(private readonly machineService = singleton(MachineService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ machine: MachineView }> => ({ machine: await this.machineService.saveIdentity(await request.json()) });
}
