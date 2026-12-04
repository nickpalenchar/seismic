import { singleton } from '../../../lib/singleton';
import { ServerService } from '../../../services/serverService.ts';
import { HttpRoute } from '../../httpRoute';

/** Requests a restart of the server, which waits until no worker is in the middle of a turn; answers `{ requested }`, 409 where the server cannot restart itself. */
export class ServerRestart extends HttpRoute {
  readonly path = '/api/v1/server/restart';

  constructor(private readonly serverService = singleton(ServerService)) {
    super();
  }

  override POST = async (): Promise<{ requested: string }> => this.serverService.requestRestart('restart');
}
