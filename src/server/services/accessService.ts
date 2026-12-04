import { hostname } from 'node:os';
import type { AccessView, AwayView } from '../../core/types';
import { Forbidden } from '../forbidden';
import { singleton } from '../lib/singleton';
import { Access } from '../remote';
import { ApiRequestService } from './apiRequestService';

/**
 * Who may reach this Seismic from other devices: the remote setting, the paired devices and the
 * pairings. Only a caller on this machine may read or change any of it; one from elsewhere is refused
 * with `Forbidden`, and told only the host's name when it reads.
 */
export class AccessService {
  constructor(
    private readonly access: Pick<Access, 'view' | 'save' | 'pair' | 'remove' | 'pairApi' | 'owner'> = singleton(Access),
    private readonly apiRequestService: ApiRequestService = singleton(ApiRequestService),
  ) {}

  /** The access settings as they read now, or for a caller from elsewhere, only the name of this machine. */
  async getAccessView(request: Request, server: Bun.Server<unknown>): Promise<AccessView | AwayView> {
    return this.apiRequestService.isCallerLocal(request, server) ? this.access.view() : { local: false, host: hostname() };
  }

  /** Saves the remote setting (`{ remote }`) and answers with the access settings as they then read. */
  async saveAccess(request: Request, server: Bun.Server<unknown>, input: unknown): Promise<AccessView> {
    this.requireLocal(request, server);
    return this.access.save(input);
  }

  /** Opens a pairing for a new device. */
  async pairDevice(request: Request, server: Bun.Server<unknown>) {
    this.requireLocal(request, server);
    return this.access.pair();
  }

  /** A link that signs a browser on this machine in (`next`: where it leads, `once`: it works once). */
  async createLoginLink(request: Request, server: Bun.Server<unknown>, input: { next?: unknown; once?: unknown }): Promise<{ url: string }> {
    this.requireLocal(request, server);
    return { url: this.access.owner.link(new URL(request.url).origin, typeof input.next === 'string' ? input.next : '/', input.once === true) };
  }

  /** A new device or the desktop app trades the code of a pairing (`{ code }`) for a one-time link; the answer is the response of that trade, refusals included. */
  async redeemPairing(request: Request, server: Bun.Server<unknown>): Promise<Response> {
    return this.access.pairApi(request, server);
  }

  /** Removes a paired device; false when it was not there. */
  async removeDevice(request: Request, server: Bun.Server<unknown>, deviceId: string): Promise<boolean> {
    this.requireLocal(request, server);
    return this.access.remove(deviceId);
  }

  private requireLocal(request: Request, server: Bun.Server<unknown>): void {
    if (!this.apiRequestService.isCallerLocal(request, server)) throw new Forbidden('onlyHere', 'only on the machine Seismic runs on');
  }
}
