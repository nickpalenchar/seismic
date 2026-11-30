import type { SetupCheck } from '../../../../../plugin/skills/demo/lib/setup.ts';
import { singleton } from '../../../lib/singleton';
import { ConfigurationService } from '../../../services/configurationService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** What the demo settings need on this machine and what is missing; answers `{ setup }`. */
export class DemoSettingsSetup extends HttpRoute {
  readonly path = '/api/v1/demo-settings/setup';

  constructor(private readonly configurationService = singleton(ConfigurationService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ setup: SetupCheck }> => ({ setup: await this.configurationService.setUpDemo(await request.json()) });
}
