import type { Harness } from '../../../core/types';
import { singleton } from '../../lib/singleton';
import { MachineService } from '../../services/machineService';
import { HttpRoute, type RouteRequest } from '../httpRoute';

/** The agent harnesses connected on this machine. `GET` answers `{ harnesses }`; `PUT` `{ harness, connected }` connects or disconnects one and answers the list as it then reads. */
export class Harnesses extends HttpRoute {
  readonly path = '/api/v1/harnesses';

  constructor(private readonly machineService = singleton(MachineService)) {
    super();
  }

  override GET = async (): Promise<{ harnesses: Harness[] }> => ({ harnesses: await this.machineService.getHarnesses() });

  override PUT = async (request: RouteRequest): Promise<{ harnesses: Harness[] }> => ({ harnesses: await this.machineService.setHarness(await request.json()) });
}
