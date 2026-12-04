import { singleton } from '../../../../lib/singleton';
import { AccessService } from '../../../../services/accessService.ts';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/** A new device or the desktop app trades the code of a pairing (`{ code }`, JSON only) for a one-time link; answers `{ url, expires }`. Open to every caller but this machine, which needs no pairing. */
export class RedeemPairing extends HttpRoute {
  readonly path = '/api/v1/access/pairings/redeem';

  constructor(private readonly accessService = singleton(AccessService)) {
    super();
  }

  override POST = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<Response> => this.accessService.redeemPairing(request, server);
}
