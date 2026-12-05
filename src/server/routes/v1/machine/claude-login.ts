import { singleton } from '../../../lib/singleton';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** The one-purpose, interactive Claude login session. No shell or command argument is accepted. */
export class MachineClaudeLogin extends HttpRoute {
  readonly path = '/api/v1/machine/claude-login';

  constructor(private readonly machineService = singleton(MachineService)) { super(); }

  override GET = async (): Promise<{ login: { output: string; running: boolean } }> => ({ login: await this.machineService.interactiveClaudeLogin('status') });
  override POST = async (request: RouteRequest): Promise<{ login: { output: string; running: boolean } }> => {
    const { action, input, token } = await request.json();
    return { login: await this.machineService.interactiveClaudeLogin(action, input, token === true) };
  };
}
