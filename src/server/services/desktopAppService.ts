import type { AppUpdate } from '../../core/types';
import { BadRequest } from '../board';
import type { AppUpdates, HandOver } from '../appUpdate';
import type { Access } from '../remote';
import type { Restarter } from '../selfUpdate';

/**
 * The desktop app (its shell) as this server knows it: the update it reports, its takeover of the
 * server, and the state a page hands over before the app rebuilds. A page's handover is kept for the
 * device, host and protocol it came from.
 */
export class DesktopAppService {
  constructor(
    private readonly appUpdates: AppUpdates,
    private readonly restarter: Restarter | undefined,
    private readonly handOver: HandOver,
    private readonly access: Pick<Access, 'deviceOf'>,
  ) {}

  /** The update the shell reported, none when it reported none. */
  async getUpdate(): Promise<AppUpdate | null> {
    return this.appUpdates.current();
  }

  /** The shell's report of its update (`{ version, notes, date, download }`); `{ rebuilt: true }` says its new build is in place, and the server restarts to use it. */
  async reportUpdate(input: unknown): Promise<AppUpdate | { updating: boolean } | null> {
    if ((input as { rebuilt?: unknown } | null)?.rebuilt === true) {
      this.restarter?.request('update');
      return { updating: !!this.restarter };
    }
    return this.appUpdates.report(input);
  }

  /** Installs the reported update by restarting once the workers paused; refused where the app cannot install it. */
  async installUpdate(): Promise<{ updating: boolean }> {
    const update = this.appUpdates.current();
    if (!this.restarter || !update || update.download) throw new BadRequest('invalid', 'no update the app can install');
    const restarter = this.restarter;
    setTimeout(() => restarter.request('update'), 100);
    return { updating: true };
  }

  /** The shell takes over the server (a restart that hands it to the new shell). */
  async takeOver(): Promise<{ taking: boolean }> {
    this.restarter?.request('takeover');
    return { taking: !!this.restarter };
  }

  /** Whether the server may restart for a rebuilt shell now (`now`), and whether the page's state of this token was handed over (`kept`). */
  async checkRebuild(request: Request, kept: unknown): Promise<{ now: boolean; kept: boolean }> {
    return { now: !this.restarter?.owner().length, kept: this.handOver.has(this.scopeOf(request), kept) };
  }

  /** What a page handed over before a rebuild, none when nothing waits. */
  async getHandover(request: Request) {
    return this.handOver.read(this.scopeOf(request));
  }

  /** A page hands over its state (`{ token, entries }`). */
  async giveHandover(request: Request, input: unknown): Promise<void> {
    this.handOver.give(this.scopeOf(request), input);
  }

  /** The page took its state back (`token`). */
  async takeHandover(request: Request, token: string | null): Promise<void> {
    this.handOver.taken(this.scopeOf(request), token);
  }

  private scopeOf(request: Request): string {
    return JSON.stringify([
      this.access.deviceOf(request) ?? null,
      request.headers.get('x-forwarded-host') ?? request.headers.get('host'),
      request.headers.get('x-forwarded-proto') ?? new URL(request.url).protocol,
    ]);
  }
}
