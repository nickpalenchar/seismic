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

test('machine setup, voice setup and demo settings need what a Seismic without them lacks', async () => {
  for (const [method, path] of [['GET', '/api/v1/machine'], ['POST', '/api/v1/machine/install'], ['POST', '/api/v1/machine/pick'], ['POST', '/api/v1/machine/first-project'], ['GET', '/api/v1/voice-setup'], ['GET', '/api/v1/demo-sites'], ['POST', '/api/v1/demo-sites/seen'], ['GET', '/api/v1/demo-sites/github/repos'], ['DELETE', '/api/v1/voice-setup/cloud'], ['POST', '/api/v1/demo-settings/check'], ['POST', '/api/v1/demo-settings/sample']] as const) {
    expect(await code(await server.send(method, path, method === 'GET' ? undefined : {}))).toEqual([404, 'noConfiguration']);
  }
});

test('the server, the desktop app and the source checkout answer on their own URLs', async () => {
  expect(await (await server.send('GET', '/api/v1/server')).json()).toEqual({ server: { restart: false, rebuild: false, why: 'dev' } });
  expect(await code(await server.send('POST', '/api/v1/server/restart', {}))).toEqual([400, 'invalid']);
  expect(await (await server.send('POST', '/api/v1/server/restart/now', {})).json()).toEqual({ restarting: false });
  expect(await (await server.send('POST', '/api/v1/server/stop', {})).json()).toEqual({ stopping: false });
  expect(await (await server.send('GET', '/api/v1/source')).json()).toEqual({ source: null });
  expect(await code(await server.send('POST', '/api/v1/source/pull', {}))).toEqual([404, 'noConfiguration']);
  expect(await (await server.send('GET', '/api/v1/desktop-app/update')).json()).toEqual({ update: null });
  expect(await code(await server.send('POST', '/api/v1/desktop-app/update/install', {}))).toEqual([400, 'invalid']);
  expect(await (await server.send('POST', '/api/v1/desktop-app/takeover', {})).json()).toEqual({ taking: false });
  expect(await (await server.send('GET', '/api/v1/desktop-app/handover')).json()).toBeNull();
});
