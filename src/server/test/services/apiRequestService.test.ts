import { expect, test } from 'bun:test';
import { ApiRequestService } from '../../services/apiRequestService';

test("the caller is local when the server's access says so", () => {
  const server = {} as Bun.Server<unknown>;
  const request = new Request('http://127.0.0.1/');
  const deviceOf = () => undefined;
  const isSecure = () => false;
  expect(new ApiRequestService({ isLocal: () => true, isSecure, deviceOf }).isCallerLocal(request, server)).toBe(true);
  expect(new ApiRequestService({ isLocal: () => false, isSecure, deviceOf }).isCallerLocal(request, server)).toBe(false);
});
