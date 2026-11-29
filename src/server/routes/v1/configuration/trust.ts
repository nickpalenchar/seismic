import { singleton } from '../../../lib/singleton';
import { ConfigurationService } from '../../../services/configurationService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** The owner confirms a repository's commands the dialog showed (`{ path, seen, held }`): they count from now on. */
export class TrustCommands extends HttpRoute {
  readonly path = '/api/v1/configuration/trust';

  constructor(private readonly configurationService = singleton(ConfigurationService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<void> => {
    (await this.configurationService.getConfig()).trust(await request.json());
  };
}
