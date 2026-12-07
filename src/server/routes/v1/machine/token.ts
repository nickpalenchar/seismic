import { singleton } from '../../../lib/singleton';
import { Forbidden } from '../../../forbidden';
import { ApiRequestService } from '../../../services/apiRequestService';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** Saves an access token (`{ token }`); answers 204. */
export class MachineToken extends HttpRoute {
  readonly path = '/api/v1/machine/token';

  constructor(
    private readonly machineService = singleton(MachineService),
    private readonly apiRequestService = singleton(ApiRequestService),
  ) { super(); }

  override POST = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<void> => {
    if (!this.apiRequestService.canRenewClaudeToken(request, server)) throw new Forbidden('claudeRenewalHttps', 'Claude token renewal requires HTTPS or local access');
    await this.machineService.saveToken(this.apiRequestService.callerIdentity(request, server), await this.bodyOf(request));
  };
}
