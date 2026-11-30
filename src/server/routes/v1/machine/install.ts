import type { MachineView } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** Installs one item of a section (`{ section, id }`); answers `{ machine }`. */
export class MachineInstall extends HttpRoute {
  readonly path = '/api/v1/machine/install';

  constructor(private readonly machineService = singleton(MachineService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ machine: MachineView }> => ({ machine: await this.machineService.install(await request.json()) });
}
