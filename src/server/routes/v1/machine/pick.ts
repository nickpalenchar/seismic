import { singleton } from '../../../lib/singleton';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** Opens the system's folder picker with a prompt (`{ prompt }`), which waits as long as the owner takes; answers `{ path }`, null when none is chosen. */
export class MachineFolderPicker extends HttpRoute {
  readonly path = '/api/v1/machine/pick';

  constructor(private readonly machineService = singleton(MachineService)) {
    super();
  }

  override POST = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<{ path: string | null }> => {
    server.timeout(request, 0);
    const { prompt } = ((await request.json().catch(() => ({}))) ?? {}) as { prompt?: unknown };
    return this.machineService.pickFolder(typeof prompt === 'string' ? prompt : '');
  };
}
