import { expect, test } from 'bun:test';
import { useChatServer } from '../../../helpers/chatServer';

const server = useChatServer();
const code = async (res: Response) => [res.status, ((await res.json()) as { code: string }).code];

test("a project's agents are paused and resumed, and a restart waits for none", async () => {
  const id = server.shop().id;
  expect((await server.send('POST', `/api/v1/projects/${id}/pause`)).status).toBe(204);
  expect((await server.send('POST', `/api/v1/projects/${id}/resume`)).status).toBe(204);
  expect(await (await server.send('POST', `/api/v1/projects/${id}/restart`)).json()).toEqual({ restarting: false });
});

test("a project's archive lists its cards and archives the finished ones", async () => {
  const id = server.shop().id;
  expect(await (await server.send('GET', `/api/v1/projects/${id}/cards/archive`)).json()).toEqual({ cards: [] });
  expect(await (await server.send('POST', `/api/v1/projects/${id}/cards/archive`)).json()).toEqual({ ids: [] });
});

test('resharing takes a positive count or none', async () => {
  const id = server.shop().id;
  expect(await code(await server.send('POST', `/api/v1/projects/${id}/reshare`, { count: 0 }))).toEqual([400, 'invalid']);
  expect((await server.send('POST', `/api/v1/projects/${id}/reshare/stop`)).status).toBe(204);
  expect((await server.send('DELETE', `/api/v1/projects/${id}/reshare`)).status).toBe(204);
});

test('refused: an unknown project, archiving without a configuration', async () => {
  expect(await code(await server.send('POST', '/api/v1/projects/nope/pause'))).toEqual([404, 'unknownProject']);
  expect(await code(await server.send('GET', '/api/v1/projects/nope/cards/archive'))).toEqual([404, 'unknownProject']);
  expect(await code(await server.send('POST', `/api/v1/projects/${server.shop().id}/archive`))).toEqual([404, 'noConfiguration']);
});
