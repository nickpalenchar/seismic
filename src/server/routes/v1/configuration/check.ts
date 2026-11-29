import type { ConfigChecked } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { ConfigurationService } from '../../../services/configurationService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/**
 * What a configuration amounts to and what is wrong with it (`{ checked }`): every project resolves,
 * no two share an id. It reads every repository, so it comes after the configuration itself. `GET`
 * checks the configuration as saved; `POST` a list of projects (the body) without saving it.
 */
export class ConfigurationCheck extends HttpRoute {
  readonly path = '/api/v1/configuration/check';

  constructor(private readonly configurationService = singleton(ConfigurationService)) {
    super();
  }

  override GET = async (): Promise<{ checked: ConfigChecked }> => ({ checked: await (await this.configurationService.getConfig()).checkSaved() });

  override POST = async (request: RouteRequest): Promise<{ checked: ConfigChecked }> => ({
    checked: await (await this.configurationService.getConfig()).check(await request.json()),
  });
}
