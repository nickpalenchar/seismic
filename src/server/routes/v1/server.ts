import type { DeveloperView } from '../../../core/types';
import { singleton } from '../../lib/singleton';
import { ServerService } from '../../services/serverService.ts';
import { HttpRoute } from '../httpRoute';

/** What the running server may do to itself here (`{ server: { restart, rebuild, why } }`). */
export class ServerRoute extends HttpRoute {
  readonly path = '/api/v1/server';

  constructor(private readonly serverService = singleton(ServerService)) {
    super();
  }

  override GET = async (): Promise<{ server: DeveloperView }> => ({ server: await this.serverService.getCapabilities() });
}
