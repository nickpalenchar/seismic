import { singleton } from '../../../lib/singleton';
import { DesktopAppService } from '../../../services/desktopAppService.ts';
import { HttpRoute } from '../../httpRoute';

/** The shell takes over the server; answers `{ taking }`. */
export class DesktopAppTakeover extends HttpRoute {
  readonly path = '/api/v1/desktop-app/takeover';

  constructor(private readonly desktopAppService = singleton(DesktopAppService)) {
    super();
  }

  override POST = async (): Promise<{ taking: boolean }> => this.desktopAppService.takeOver();
}
