import { expect, test } from 'bun:test';
import { useChatServer } from '../../../../helpers/chatServer';

const server = useChatServer();
const code = async (res: Response) => [res.status, ((await res.json()) as { code: string }).code];

test('refused: an unknown thread, for a card and for opening', async () => {
  expect(await code(await server.send('POST', '/api/v1/threads/999/card'))).toEqual([404, 'unknownThread']);
  expect(await code(await server.send('POST', '/api/v1/threads/999/open', {}))).toEqual([404, 'unknownThread']);
  expect(await code(await server.send('POST', '/api/v1/threads/x/card'))).toEqual([404, 'unknownThread']);
});
