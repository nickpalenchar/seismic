import type { GithubRepoList } from '../../../../../core/types';
import { singleton } from '../../../../lib/singleton';
import { DemoSiteService } from '../../../../services/demoSiteService';
import { HttpRoute } from '../../../httpRoute';

/** The GitHub repositories the owner may publish to (`{ repos }`). */
export class DemoSitesGithubRepos extends HttpRoute {
  readonly path = '/api/v1/demo-sites/github/repos';

  constructor(private readonly demoSiteService = singleton(DemoSiteService)) {
    super();
  }

  override GET = async (): Promise<{ repos: GithubRepoList }> => ({ repos: await this.demoSiteService.getGithubRepos() });
}
