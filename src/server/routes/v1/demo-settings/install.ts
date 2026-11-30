import type { DemoSettingsView } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { ConfigurationService } from '../../../services/configurationService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** Installs the demo voice the settings name; answers `{ demoSettings }`. */
export class DemoSettingsInstall extends HttpRoute {
  readonly path = '/api/v1/demo-settings/install';

  constructor(private readonly configurationService = singleton(ConfigurationService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ demoSettings: DemoSettingsView }> => ({ demoSettings: await this.configurationService.installDemoVoice(await request.json()) });
}
