import type { DemoSitesView } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { DemoSiteService } from '../../../services/demoSiteService';
import { HttpRoute } from '../../httpRoute';

/** The owner has seen what the setup under way ended with; answers `{ demoSites }`. */
export class DemoSitesSeen extends HttpRoute {
  readonly path = '/api/v1/demo-sites/seen';

  constructor(private readonly demoSiteService = singleton(DemoSiteService)) {
    super();
  }

  override POST = async (): Promise<{ demoSites: DemoSitesView }> => ({ demoSites: await this.demoSiteService.markSeen() });
}
