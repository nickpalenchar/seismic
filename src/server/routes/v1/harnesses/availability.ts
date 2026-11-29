import type { HarnessAvailability } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { MachineService } from '../../../services/machineService';
import { HttpRoute } from '../../httpRoute';

/** Which harnesses are connected and which of them are ready now (`{ availability }`): readiness is transient and only steers the choice among connected ones. */
export class HarnessAvailabilityRoute extends HttpRoute {
  readonly path = '/api/v1/harnesses/availability';

  constructor(private readonly machineService = singleton(MachineService)) {
    super();
  }

  override GET = async (): Promise<{ availability: HarnessAvailability }> => ({ availability: await this.machineService.getHarnessAvailability() });
}
