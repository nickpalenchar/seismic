import type { SetupRepoCheck } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** What a repository to clone is (`{ clone }`); answers `{ repository }`. */
export class MachineRepository extends HttpRoute {
  readonly path = '/api/v1/machine/repository';

  constructor(private readonly machineService = singleton(MachineService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ repository: SetupRepoCheck }> => ({ repository: await this.machineService.checkRepository(await request.json()) });
}
