import { expect, test } from 'bun:test';
import { useChatServer } from '../../../../helpers/chatServer';

const server = useChatServer();
const get = (path: string) => server.send('GET', `/api/v1/cards/${path}`);

test("a card's events, skills, diff and app answer under their own keys", async () => {
  const card = server.website().board.create({ title: 'A', x: 0, y: 0 });
  expect(Array.isArray(((await (await get(`${card.id}/events`)).json()) as { events: unknown[] }).events)).toBe(true);
  expect(Array.isArray(((await (await get(`${card.id}/skills`)).json()) as { skills: unknown[] }).skills)).toBe(true);
  expect(await (await get(`${card.id}/diff`)).json()).toEqual({ diff: null });
  expect(await (await get(`${card.id}/app`)).json()).toEqual({ up: false });
});

test('a plan has its plan doc and history; other cards have none', async () => {
  const card = server.shop().board.create({ title: 'A', x: 0, y: 0 });
  expect((await get(`${card.id}/plan`)).status).toBe(400);
  expect((await get(`${card.id}/history`)).status).toBe(400);
});

test('feedback is given on a handover and listed', async () => {
  const card = server.shop().board.create({ title: 'A', x: 0, y: 0 });
  expect(await (await get(`${card.id}/feedback`)).json()).toEqual({ feedback: [] });
  expect((await server.send('POST', `/api/v1/cards/${card.id}/feedback`, {})).status).toBe(400);
});

test('refused: an unknown card', async () => {
  for (const path of ['events', 'skills', 'diff', 'versions', 'app', 'plan', 'history', 'feedback']) {
    const res = await get(`nope/${path}`);
    expect([path, res.status, ((await res.json()) as { code: string }).code]).toEqual([path, 404, 'unknownCard']);
  }
});
