import { singleton } from '../../../lib/singleton';
import { ApiRequestService } from '../../../services/apiRequestService';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** The one-purpose, interactive Claude login session. No shell or command argument is accepted. */
export class MachineClaudeLogin extends HttpRoute {
  readonly path = '/api/v1/machine/claude-login';

  constructor(
    private readonly machineService = singleton(MachineService),
    private readonly apiRequestService = singleton(ApiRequestService),
  ) { super(); }

  override GET = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<Response> =>
    this.answer(request, server, 'status');

  override POST = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<Response> => {
    const { action, input, token } = await request.json();
    return this.answer(request, server, action, input, token === true);
  };

  private async answer(request: RouteRequest, server: Bun.Server<unknown>, action: unknown, input?: unknown, token?: boolean): Promise<Response> {
    const caller = this.apiRequestService.callerIdentity(request, server);
    const login = await this.machineService.interactiveClaudeLogin(caller, action, input, token);
    return Response.json({ login }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
