import type { SetupFolder } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** What a folder is for a first project (`{ path }`); answers `{ folder }`. */
export class MachineFolder extends HttpRoute {
  readonly path = '/api/v1/machine/folder';

  constructor(private readonly machineService = singleton(MachineService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ folder: SetupFolder }> => ({ folder: await this.machineService.checkFolder(await request.json()) });
}
