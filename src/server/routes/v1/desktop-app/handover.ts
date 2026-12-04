import { singleton } from '../../../lib/singleton';
import { DesktopAppService } from '../../../services/desktopAppService.ts';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** What a page hands over before the shell rebuilds, so a reload keeps it: `GET` reads it, `POST` gives it (`{ token, entries }`), `DELETE ?token=` says the page took it back. */
export class DesktopAppHandover extends HttpRoute {
  readonly path = '/api/v1/desktop-app/handover';

  constructor(private readonly desktopAppService = singleton(DesktopAppService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<Response> => Response.json(await this.desktopAppService.getHandover(request));

  override POST = async (request: RouteRequest): Promise<{ ok: true }> => {
    await this.desktopAppService.giveHandover(request, await request.json());
    return { ok: true };
  };

  override DELETE = async (request: RouteRequest): Promise<void> => this.desktopAppService.takeHandover(request, new URL(request.url).searchParams.get('token'));
}
