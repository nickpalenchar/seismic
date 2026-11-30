import type { DemoSitesView } from '../../../core/types';
import { singleton } from '../../lib/singleton';
import { DemoSiteService } from '../../services/demoSiteService';
import { HttpRoute, type RouteRequest } from '../httpRoute';

/** The sites this machine publishes demos on (`{ demoSites }`). `POST` adds one (once a publish there went through), `DELETE ?url=` removes one; both answer `{ demoSites }`. */
export class DemoSites extends HttpRoute {
  readonly path = '/api/v1/demo-sites';

  constructor(private readonly demoSiteService = singleton(DemoSiteService)) {
    super();
  }

  override GET = async (): Promise<{ demoSites: DemoSitesView }> => ({ demoSites: await this.demoSiteService.getView() });

  override POST = async (request: RouteRequest): Promise<{ demoSites: DemoSitesView }> => ({ demoSites: await this.demoSiteService.add(await request.json()) });

  override DELETE = async (request: RouteRequest): Promise<{ demoSites: DemoSitesView }> => ({
    demoSites: await this.demoSiteService.remove(new URL(request.url).searchParams.get('url') ?? ''),
  });
}
