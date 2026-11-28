import { expect, test } from 'bun:test';
import { useChatServer } from '../../helpers/chatServer';

const server = useChatServer();
const code = async (res: Response) => [res.status, ((await res.json()) as { code: string }).code];

test('lists the feedback the owner gave, on every project', async () => {
  expect(await (await server.send('GET', '/api/v1/feedback')).json()).toEqual({ feedback: [] });
});

test('a Seismic without a configuration of its own refuses the configuration actions', async () => {
  expect(await code(await server.send('GET', '/api/v1/configuration/check'))).toEqual([404, 'noConfiguration']);
  expect(await code(await server.send('POST', '/api/v1/configuration/check', []))).toEqual([404, 'noConfiguration']);
  expect(await code(await server.send('POST', '/api/v1/configuration/retry'))).toEqual([404, 'noConfiguration']);
  expect(await code(await server.send('POST', '/api/v1/configuration/trust', {}))).toEqual([404, 'noConfiguration']);
  expect(await code(await server.send('POST', '/api/v1/configuration/share-settings', {}))).toEqual([404, 'noConfiguration']);
});

test('a Seismic without a machine setup refuses the harness routes', async () => {
  expect(await code(await server.send('GET', '/api/v1/harnesses'))).toEqual([404, 'noConfiguration']);
  expect(await code(await server.send('PUT', '/api/v1/harnesses', { harness: 'codex', connected: true }))).toEqual([404, 'noConfiguration']);
  expect(await code(await server.send('GET', '/api/v1/harnesses/availability'))).toEqual([404, 'noConfiguration']);
});
