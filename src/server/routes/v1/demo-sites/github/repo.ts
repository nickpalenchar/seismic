import type { GithubRepoView } from '../../../../../core/types';
import { singleton } from '../../../../lib/singleton';
import { DemoSiteService } from '../../../../services/demoSiteService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/** One GitHub repository (`?repo=`) and what its folder (`?folder=`) holds (`{ repo }`). */
export class DemoSitesGithubRepo extends HttpRoute {
  readonly path = '/api/v1/demo-sites/github/repo';

  constructor(private readonly demoSiteService = singleton(DemoSiteService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ repo: GithubRepoView }> => {
    const query = new URL(request.url).searchParams;
    return { repo: await this.demoSiteService.getGithubRepo(query.get('repo') ?? '', query.get('folder') ?? '') };
  };
}
