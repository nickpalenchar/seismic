import type { DemoVoiceCheck } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { ConfigurationService } from '../../../services/configurationService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** What the demo voice settings (a draft, not saved) would do; answers `{ check }`. */
export class DemoSettingsCheck extends HttpRoute {
  readonly path = '/api/v1/demo-settings/check';

  constructor(private readonly configurationService = singleton(ConfigurationService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ check: DemoVoiceCheck }> => ({ check: await this.configurationService.checkDemoVoice(await request.json()) });
}
