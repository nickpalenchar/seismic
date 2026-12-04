import type { AppUpdate } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { DesktopAppService } from '../../../services/desktopAppService.ts';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** The update of the desktop app (`GET`: `{ update }`, null when none). `POST` is the shell's report of it (`{ version, notes, date, download }`), or `{ rebuilt: true }` once its new build is in place. */
export class DesktopAppUpdate extends HttpRoute {
  readonly path = '/api/v1/desktop-app/update';

  constructor(private readonly desktopAppService = singleton(DesktopAppService)) {
    super();
  }

  override GET = async (): Promise<{ update: AppUpdate | null }> => ({ update: await this.desktopAppService.getUpdate() });

  override POST = async (request: RouteRequest) => this.desktopAppService.reportUpdate(await request.json());
}
