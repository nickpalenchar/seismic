import type { DemoSitesView } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { DemoSiteService } from '../../../services/demoSiteService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** Connects a site by the code another machine made for it (`{ code }`); answers `{ demoSites }`. */
export class DemoSitesConnect extends HttpRoute {
  readonly path = '/api/v1/demo-sites/connect';

  constructor(private readonly demoSiteService = singleton(DemoSiteService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ demoSites: DemoSitesView }> => ({ demoSites: await this.demoSiteService.connect(await request.json()) });
}
