import type { OwnerSettingViews } from '../../../../core/types';
import { ConfigurationService } from '../../../services/configurationService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';
import { singleton } from '../../../lib/singleton';

/** One of the owner's system-level settings (`OWNER_SETTINGS`, as `settings.json` names it): read, and saved on its own. */
export class Setting extends HttpRoute {
  readonly path = '/api/v1/settings/:settingName';

  constructor(private readonly configurationService = singleton(ConfigurationService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ setting: OwnerSettingViews[keyof OwnerSettingViews] }> => {
    const settings = await this.configurationService.getOwnerSettings();
    return { setting: settings.view(settings.named(request.params.settingName!)) };
  };

  override PUT = async (request: RouteRequest): Promise<{ setting: OwnerSettingViews[keyof OwnerSettingViews] }> => {
    const settings = await this.configurationService.getOwnerSettings();
    const name = settings.named(request.params.settingName!);
    return { setting: settings.save(name, await this.bodyOf(request)) };
  };
}
