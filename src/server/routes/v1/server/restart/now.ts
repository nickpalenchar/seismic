import { singleton } from '../../../../lib/singleton';
import { ServerService } from '../../../../services/serverService.ts';
import { HttpRoute } from '../../../httpRoute';

/** Lets the restart that waits for workers go ahead now; answers `{ restarting }`, false when none waits. */
export class ServerRestartNow extends HttpRoute {
  readonly path = '/api/v1/server/restart/now';

  constructor(private readonly serverService = singleton(ServerService)) {
    super();
  }

  override POST = async (): Promise<{ restarting: boolean }> => this.serverService.runWaitingRestart();
}
