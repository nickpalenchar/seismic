import type { Access } from '../remote';

/** What is known of who sends a request to the API. */
export class ApiRequestService {
  constructor(private readonly access: Pick<Access, 'isLocal'>) {}

  /** Whether the request comes from the machine Seismic runs on: loopback, under one of its names, forwarded by no proxy. */
  isCallerLocal(request: Request, server: Bun.Server<unknown>): boolean {
    return this.access.isLocal(request, server);
  }
}
