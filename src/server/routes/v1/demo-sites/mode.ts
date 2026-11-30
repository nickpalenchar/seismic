import type { DemoSitesView } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { DemoSiteService } from '../../../services/demoSiteService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** How a site publishes (`{ url, mode }`): directly, or through a pull request; answers `{ demoSites }`. */
export class DemoSitesMode extends HttpRoute {
  readonly path = '/api/v1/demo-sites/mode';

  constructor(private readonly demoSiteService = singleton(DemoSiteService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ demoSites: DemoSitesView }> => ({ demoSites: await this.demoSiteService.setMode(await request.json()) });
}
