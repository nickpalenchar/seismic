import { singleton } from '../../../lib/singleton';
import { AccessService } from '../../../services/accessService.ts';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** A link that signs a browser on this machine in (`{ next?, once? }`), from this machine only; answers `{ url }`. */
export class LoginLinks extends HttpRoute {
  readonly path = '/api/v1/access/login-links';

  constructor(private readonly accessService = singleton(AccessService)) {
    super();
  }

  override POST = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<{ url: string }> =>
    this.accessService.createLoginLink(request, server, ((await request.json().catch(() => null)) ?? {}) as { next?: unknown; once?: unknown });
}
