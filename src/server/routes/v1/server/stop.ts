import { singleton } from '../../../lib/singleton';
import { ServerService } from '../../../services/serverService.ts';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** Stops the server, the way Ctrl-C does; `X-Seismic-Stop-Once: 1` waits until the workers in the middle of a turn are done. Answers `{ stopping }`. */
export class ServerStop extends HttpRoute {
  readonly path = '/api/v1/server/stop';

  constructor(private readonly serverService = singleton(ServerService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ stopping: boolean }> => this.serverService.stop(request.headers.get('X-Seismic-Stop-Once') === '1');
}
