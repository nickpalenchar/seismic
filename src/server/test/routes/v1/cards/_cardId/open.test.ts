import { expect, test } from 'bun:test';
import { useChatServer } from '../../../../helpers/chatServer';

const server = useChatServer();
const code = async (res: Response) => [res.status, ((await res.json()) as { code: string }).code];

test('refused: no file, an unknown card', async () => {
  const card = server.shop().board.create({ title: 'A', x: 0, y: 0 });
  expect(await code(await server.send('POST', `/api/v1/cards/${card.id}/open`, {}))).toEqual([400, 'invalid']);
  expect(await code(await server.send('POST', '/api/v1/cards/nope/open', { file: 'a.txt' }))).toEqual([404, 'unknownCard']);
});
