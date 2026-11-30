import { singleton } from '../../../lib/singleton';
import { DemoSiteService } from '../../../services/demoSiteService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** The code with which another machine connects to the site with the URL of `?url=` (`{ code }`). */
export class DemoSitesCode extends HttpRoute {
  readonly path = '/api/v1/demo-sites/code';

  constructor(private readonly demoSiteService = singleton(DemoSiteService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ code: string }> => this.demoSiteService.getCode(new URL(request.url).searchParams.get('url') ?? '');
}
