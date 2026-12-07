import { singleton } from '../../../lib/singleton';
import { Forbidden } from '../../../forbidden';
import { ApiRequestService } from '../../../services/apiRequestService';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** Opens the login of an item in a terminal (`{ section, id, token? }`); answers `{ login: { opened, command } }`. */
export class MachineLogin extends HttpRoute {
  readonly path = '/api/v1/machine/login';

  constructor(private readonly machineService = singleton(MachineService), private readonly apiRequestService = singleton(ApiRequestService)) {
    super();
  }

  override POST = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<{ login: { opened: boolean; command: string } }> => {
    const body = await this.bodyOf(request);
    if (body.token && !this.apiRequestService.canRenewClaudeToken(request, server)) throw new Forbidden('claudeRenewalHttps', 'Claude token renewal requires HTTPS or local access');
    return { login: await this.machineService.login(body) };
  };
}
