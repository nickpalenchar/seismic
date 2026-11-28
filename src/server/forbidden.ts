import type { ErrorCode } from '../core/types';

/** A request the caller may not make (answered 403), such as one that is only for this machine. */
export class Forbidden extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}
