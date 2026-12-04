import type { DeveloperView } from '../../core/types';
import { BadRequest } from '../board';
import type { Restarter } from '../selfUpdate';

/** The running Seismic server itself: whether it may restart or rebuild itself here, and stopping it. */
export class ServerService {
  constructor(
    private readonly restarter: Restarter | undefined,
    private readonly capabilities: DeveloperView,
    private readonly stopServer: ((graceful?: boolean) => void) | undefined,
  ) {}

  /** What the server may do to itself here, and why not where it may not. */
  async getCapabilities(): Promise<DeveloperView> {
    return this.capabilities;
  }

  /** Requests a restart (`restart`), or one that installs the dependencies again first (`rebuild`); it waits until no worker is in the middle of a turn. */
  async requestRestart(what: 'restart' | 'rebuild'): Promise<{ requested: string }> {
    if (!this.restarter || !this.capabilities[what]) throw new BadRequest('invalid', `Seismic cannot ${what} itself here`);
    const restarter = this.restarter;
    setTimeout(() => restarter.request(what === 'rebuild' ? 'rebuild' : 'owner'), 100);
    return { requested: what };
  }

  /** Lets the restart that waits for workers go ahead now; `restarting: false` when none waits. */
  async runWaitingRestart(): Promise<{ restarting: boolean }> {
    const restarter = this.restarter;
    const due = !!restarter?.due();
    if (due) setTimeout(() => restarter!.now(), 100);
    return { restarting: due };
  }

  /** Stops the server (`graceful`: once the workers in the middle of a turn are done); `stopping: false` where this server cannot be stopped. */
  async stop(graceful: boolean): Promise<{ stopping: boolean }> {
    const stopServer = this.stopServer;
    if (!stopServer) return { stopping: false };
    setTimeout(() => stopServer(graceful), 100);
    return { stopping: true };
  }
}
