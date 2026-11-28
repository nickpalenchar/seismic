import { AccessService } from '../../../../services/accessService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** Removes a paired device, from this machine only; answers `{ removed }`, false when it was not there. */
export class Device extends HttpRoute {
  readonly path = '/api/v1/access/devices/:deviceId';

  constructor(private readonly accessService = singleton(AccessService)) {
    super();
  }

  override DELETE = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<{ removed: boolean }> => ({
    removed: await this.accessService.removeDevice(request, server, request.params.deviceId!),
  });
}
