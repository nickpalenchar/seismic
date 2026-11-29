import { singleton } from '../../../lib/singleton';
import { ConfigurationService } from '../../../services/configurationService';
import { HttpRoute } from '../../httpRoute';

/** "Try again": the running projects take the saved configuration over again, so what did not start as saved tries again. */
export class RetryConfiguration extends HttpRoute {
  readonly path = '/api/v1/configuration/retry';

  constructor(private readonly configurationService = singleton(ConfigurationService)) {
    super();
  }

  override POST = async (): Promise<void> => {
    await (await this.configurationService.getConfig()).retry();
  };
}
