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
    private readonly access: Pick<Access, 'view' | 'save' | 'pair' | 'remove'> = singleton(Access),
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

  /** Removes a paired device; false when it was not there. */
  async removeDevice(request: Request, server: Bun.Server<unknown>, deviceId: string): Promise<boolean> {
    this.requireLocal(request, server);
    return this.access.remove(deviceId);
  }

  private requireLocal(request: Request, server: Bun.Server<unknown>): void {
    if (!this.apiRequestService.isCallerLocal(request, server)) throw new Forbidden('onlyHere', 'only on the machine Seismic runs on');
  }
}
