import type { DemoSitesView, GithubRepoList, GithubRepoView } from '../../core/types';
import { NotFound } from '../notFound';
import type { SiteSetup } from '../siteSetup';

/** The sites this machine publishes demos on: listed, added once a publish there went through, connected by code, removed. A Seismic without a configuration refuses each call with `NotFound`. */
export class DemoSiteService {
  constructor(private readonly siteSetup: SiteSetup | undefined) {}

  /** The sites, and the setup under way. */
  async getView(): Promise<DemoSitesView> {
    return this.requireSiteSetup().view();
  }

  /** Adds a site (the input says how: its URL and the way to publish there). */
  async add(input: unknown): Promise<DemoSitesView> {
    return this.requireSiteSetup().add(input);
  }

  /** Removes the site with this URL. */
  async remove(url: string): Promise<DemoSitesView> {
    return this.requireSiteSetup().remove({ url });
  }

  /** The owner has seen what the setup under way ended with. */
  async markSeen(): Promise<DemoSitesView> {
    const siteSetup = this.requireSiteSetup();
    siteSetup.seen();
    return siteSetup.view();
  }

  /** Connects a site by the code another machine made for it (`{ code }`). */
  async connect(input: unknown): Promise<DemoSitesView> {
    return this.requireSiteSetup().connect(input);
  }

  /** The code with which another machine connects to the site with this URL. */
  async getCode(url: string): Promise<{ code: string }> {
    return this.requireSiteSetup().code(url);
  }

  /** The GitHub repositories the owner may publish to. */
  async getGithubRepos(): Promise<GithubRepoList> {
    return this.requireSiteSetup().repos();
  }

  /** One GitHub repository, and what a folder of it holds. */
  async getGithubRepo(repo: string, folder: string): Promise<GithubRepoView> {
    return this.requireSiteSetup().repo(repo, folder);
  }

  /** How a site publishes: directly, or through a pull request (`{ url, mode }`). */
  async setMode(input: unknown): Promise<DemoSitesView> {
    return this.requireSiteSetup().mode(input);
  }

  private requireSiteSetup(): SiteSetup {
    if (!this.siteSetup) throw new NotFound('noConfiguration', 'this Seismic keeps no demo sites');
    return this.siteSetup;
  }
}
