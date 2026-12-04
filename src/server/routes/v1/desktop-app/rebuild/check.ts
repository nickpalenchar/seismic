import { singleton } from '../../../../lib/singleton';
import { DesktopAppService } from '../../../../services/desktopAppService.ts';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/** Whether the server may restart for the rebuilt shell now, and whether the state of the page's handover (`{ kept: token }`) arrived: answers `{ now, kept }`. */
export class DesktopAppRebuildCheck extends HttpRoute {
  readonly path = '/api/v1/desktop-app/rebuild/check';

  constructor(private readonly desktopAppService = singleton(DesktopAppService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ now: boolean; kept: boolean }> => {
    const { kept } = ((await request.json().catch(() => null)) ?? {}) as { kept?: unknown };
    return this.desktopAppService.checkRebuild(request, kept);
  };
}
