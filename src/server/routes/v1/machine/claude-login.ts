import { singleton } from '../../../lib/singleton';
import { Forbidden } from '../../../forbidden';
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
    const watch = query.get('watch');
    if (watch) return this.watch(request, server, watch);
    return this.answer(request, server, 'status', undefined, query.get('token') === '1', query.get('sessionId') ?? undefined);
  };

  override POST = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<Response> => {
    const { action, input, token, sessionId } = await this.bodyOf(request);
    return this.answer(request, server, action, input, token === true, sessionId);
  };

  private async answer(request: RouteRequest, server: Bun.Server<unknown>, action: unknown, input?: unknown, token?: boolean, sessionId?: unknown): Promise<Response> {
    const caller = this.apiRequestService.callerIdentity(request, server);
    const login = await this.machineService.interactiveClaudeLogin(caller, action, input, token, sessionId, this.apiRequestService.canRenewClaudeToken(request, server));
    return Response.json({ login }, { headers: { 'Cache-Control': 'no-store' } });
  }

  private watch(request: RouteRequest, server: Bun.Server<unknown>, id: string): Response {
    if (!this.apiRequestService.canRenewClaudeToken(request, server)) throw new Forbidden('claudeRenewalHttps', 'Claude token renewal requires HTTPS or local access');
    const caller = this.apiRequestService.callerIdentity(request, server);
    server.timeout(request, 0);
    const encoder = new TextEncoder();
    let unsubscribe: (() => void) | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    const cleanup = () => { clearInterval(heartbeat); unsubscribe?.(); };
    const stream = new ReadableStream({
      start: (out) => {
        out.enqueue(encoder.encode(': connected\n\n'));
        let ended = false;
        unsubscribe = this.machineService.watchClaudeRenewal(caller, id, () => {
          ended = true;
          cleanup();
          out.enqueue(encoder.encode('data: ended\n\n'));
          out.close();
        });
        if (!ended) heartbeat = setInterval(() => out.enqueue(encoder.encode(': heartbeat\n\n')), 15_000).unref();
      },
      cancel: cleanup,
    });
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
  }
}
