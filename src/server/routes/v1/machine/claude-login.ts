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

  override GET = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<Response> => {
    const query = new URL(request.url).searchParams;
    return this.answer(request, server, 'status', undefined, query.get('token') === '1', query.get('sessionId') ?? undefined);
  };

  override POST = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<Response> => {
    const { action, input, token, sessionId } = await this.bodyOf(request);
    return this.answer(request, server, action, input, token === true, sessionId);
  };

  private async answer(request: RouteRequest, server: Bun.Server<unknown>, action: unknown, input?: unknown, token?: boolean, sessionId?: unknown): Promise<Response> {
    const caller = this.apiRequestService.callerIdentity(request, server);
    const login = await this.machineService.interactiveClaudeLogin(caller, action, input, token, sessionId);
    return Response.json({ login }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
