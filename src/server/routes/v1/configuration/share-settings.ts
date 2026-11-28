import type { SettingsShared } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { ConfigurationService } from '../../../services/configurationService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** "Take over into the repository for everyone" (`{ path, direct }`): the repository's settings for this machine into its settings file. Answered with `{ shared }`. */
export class ShareSettings extends HttpRoute {
  readonly path = '/api/v1/configuration/share-settings';

  constructor(private readonly configurationService = singleton(ConfigurationService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ shared: SettingsShared }> => ({
    shared: await (await this.configurationService.getConfig()).shareSettings(await request.json()),
  });
}
