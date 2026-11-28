import { expect, test } from 'bun:test';
import { useChatServer } from '../../../../helpers/chatServer';

const server = useChatServer();
const code = async (res: Response) => [res.status, ((await res.json()) as { code: string }).code];

test('a script stands in for an agent only on a Seismic with idle workers', async () => {
  const card = server.shop().board.create({ title: 'A', x: 0, y: 0 });
  expect(await code(await server.send('POST', `/api/v1/cards/${card.id}/stand-in`, { say: 'hi' }))).toEqual([400, 'invalid']);
  expect(await code(await server.send('POST', '/api/v1/cards/nope/stand-in', { say: 'hi' }))).toEqual([404, 'unknownCard']);
});

test('a demo is rebuilt only where the card has a demo video', async () => {
  const card = server.shop().board.create({ title: 'A', x: 0, y: 0 });
  expect(await code(await server.send('POST', `/api/v1/cards/${card.id}/demo-rebuilt`))).toEqual([400, 'noShare']);
  expect(await code(await server.send('POST', '/api/v1/cards/nope/demo-rebuilt'))).toEqual([404, 'unknownCard']);
});
