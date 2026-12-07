import { Forbidden } from '../forbidden';
import { singleton } from '../lib/singleton';
import { Access } from '../remote';

/** What is known of who sends a request to the API. */
export class ApiRequestService {
  constructor(private readonly access: Pick<Access, 'isLocal' | 'isSecure' | 'deviceOf'> = singleton(Access)) {}

  /** Whether the request comes from the machine Seismic runs on: loopback, under one of its names, forwarded by no proxy. */
  isCallerLocal(request: Request, server: Bun.Server<unknown>): boolean {
    return this.access.isLocal(request, server);
  }

  canRenewClaudeToken(request: Request, server: Bun.Server<unknown>): boolean {
    return this.access.isSecure(request, server);
  }

  /** Identifies a guarded request by its admitted paired device or the local owner. */
  callerIdentity(request: Request, server: Bun.Server<unknown>): string {
    const device = this.access.deviceOf(request);
    if (device) return `device:${device}`;
    if (this.isCallerLocal(request, server)) return 'local';
    throw new Forbidden('invalid', 'No authenticated device');
  }
}
