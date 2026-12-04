import { singleton } from '../../../../lib/singleton';
import { DesktopAppService } from '../../../../services/desktopAppService.ts';
import { HttpRoute } from '../../../httpRoute';

/** Installs the reported update by restarting once the workers paused; answers `{ updating }`. */
export class DesktopAppUpdateInstall extends HttpRoute {
  readonly path = '/api/v1/desktop-app/update/install';

  constructor(private readonly desktopAppService = singleton(DesktopAppService)) {
    super();
  }

  override POST = async (): Promise<{ updating: boolean }> => this.desktopAppService.installUpdate();
}
