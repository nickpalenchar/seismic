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

test("the owner adds a card to a project, and a project's settings need a configuration", async () => {
  const id = server.shop().id;
  const { card } = (await (await server.send('POST', `/api/v1/projects/${id}/cards`, { title: 'Added', x: 0, y: 0 })).json()) as { card: { id: string; title: string } };
  expect(card.title).toBe('Added');
  expect(server.shop().board.item(card.id)?.title).toBe('Added');
  expect(await code(await server.send('POST', '/api/v1/projects/nope/cards', { title: 'X', x: 0, y: 0 }))).toEqual([404, 'unknownProject']);
  expect(await code(await server.send('POST', `/api/v1/projects/${id}/cards`, { title: 'x', x: 'links', y: 0 }))).toEqual([400, 'invalid']);
  expect(await code(await server.send('GET', `/api/v1/projects/${id}/settings`))).toEqual([404, 'noConfiguration']);
  expect(await code(await server.send('PUT', `/api/v1/projects/${id}/settings`, {}))).toEqual([404, 'noConfiguration']);
});

test('a project answers its snapshot, its demo site and its repositories', async () => {
  const id = server.shop().id;
  const { project } = (await (await server.send('GET', `/api/v1/projects/${id}`)).json()) as { project: { items: unknown[] } };
  expect(Array.isArray(project.items)).toBe(true);
  expect(await code(await server.send('GET', '/api/v1/projects/nope'))).toEqual([404, 'unknownProject']);
  expect(await (await server.send('GET', `/api/v1/projects/${id}/demo-site`)).json()).toEqual({ demoSite: null });
  expect(await code(await server.send('GET', `/api/v1/projects/${id}/repos`))).toEqual([404, 'noConfiguration']);
  expect(await code(await server.send('PATCH', `/api/v1/projects/${id}/repos/nope/plan-dir`, { x: 1, y: 2 }))).toEqual([400, 'invalid']);
});
