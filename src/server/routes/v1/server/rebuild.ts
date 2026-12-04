import { singleton } from '../../../lib/singleton';
import { ServerService } from '../../../services/serverService.ts';
import { HttpRoute } from '../../httpRoute';

/** Requests a restart that installs the dependencies again first; answers `{ requested }`. */
export class ServerRebuild extends HttpRoute {
  readonly path = '/api/v1/server/rebuild';

  constructor(private readonly serverService = singleton(ServerService)) {
    super();
  }

  override POST = async (): Promise<{ requested: string }> => this.serverService.requestRestart('rebuild');
}
