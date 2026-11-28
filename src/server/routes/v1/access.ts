import type { AccessView, AwayView } from '../../../core/types';
import { AccessService } from '../../services/accessService';
import { HttpRoute, type RouteRequest } from '../httpRoute';
import { singleton } from '../../lib/singleton';

/**
 * Who may reach this Seismic from other devices. `GET` answers `{ access }`: the settings to a caller
 * on this machine, only the host's name (`{ local: false, host }`) to one from elsewhere. `PUT` saves
 * `{ remote }`, from this machine only, and answers `{ access }` as it then reads.
 */
export class AccessRoute extends HttpRoute {
  readonly path = '/api/v1/access';

  constructor(private readonly accessService = singleton(AccessService)) {
    super();
  }

  override GET = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<{ access: AccessView | AwayView }> => ({
    access: await this.accessService.getAccessView(request, server),
  });

  override PUT = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<{ access: AccessView }> => ({
    access: await this.accessService.saveAccess(request, server, await request.json()),
  });
}
