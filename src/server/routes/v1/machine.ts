import type { MachineSectionId, MachineView } from '../../../core/types';
import { singleton } from '../../lib/singleton';
import { MachineService } from '../../services/machineService';
import { HttpRoute, type RouteRequest } from '../httpRoute';

/** What this machine needs for Seismic to run, as the setup assistant checks it (`{ machine }`); `?sections=a,b` limits it to some sections. */
export class Machine extends HttpRoute {
  readonly path = '/api/v1/machine';

  constructor(private readonly machineService = singleton(MachineService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ machine: MachineView }> => ({
    machine: await this.machineService.getMachine(new URL(request.url).searchParams.get('sections')?.split(',').filter(Boolean) as MachineSectionId[] | undefined),
  });
}
