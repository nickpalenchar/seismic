import type { Pairing } from '../../../../core/types';
import { AccessService } from '../../../services/accessService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';
import { singleton } from '../../../lib/singleton';

/** Opens a pairing for a new device (`{ pairing }`), from this machine only. */
export class Pairings extends HttpRoute {
  readonly path = '/api/v1/access/pairings';

  constructor(private readonly accessService = singleton(AccessService)) {
    super();
  }

  override POST = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<{ pairing: Pairing }> => ({
    pairing: await this.accessService.pairDevice(request, server),
  });
}
