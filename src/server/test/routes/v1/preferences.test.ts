import { expect, test } from 'bun:test';
import { useChatServer } from '../../helpers/chatServer';

const server = useChatServer();
const code = async (res: Response) => [res.status, ((await res.json()) as { code: string }).code];

test("a rule is given, changed, removed and found by its id on whichever project it is", async () => {
  const board = server.website().board;
  expect((await server.send('POST', '/api/v1/preferences', { project: server.website().id, text: 'Tests in English.' })).status).toBe(204);
  const [rule] = board.preferences('active');
  expect(rule?.text).toBe('Tests in English.');
  expect((await server.send('PATCH', `/api/v1/preferences/${rule!.id}`, { text: 'Tests in German.' })).status).toBe(204);
  expect(board.preferences('active')[0]?.text).toBe('Tests in German.');
  expect((await server.send('DELETE', `/api/v1/preferences/${rule!.id}`)).status).toBe(204);
  expect(board.preferences('active')).toEqual([]);
});

test('a proposed rule is accepted or rejected', async () => {
  const board = server.shop().board;
  const [first, second] = [board.proposePreference('One.', {}), board.proposePreference('Two.', {})];
  expect((await server.send('POST', `/api/v1/preferences/${first}/accept`, { text: 'One, reworded.' })).status).toBe(204);
  expect(board.preferences('active').map((p) => p.text)).toEqual(['One, reworded.']);
  expect((await server.send('POST', `/api/v1/preferences/${second}/reject`)).status).toBe(204);
  expect(board.preferences('proposed')).toEqual([]);
});

test('refused: no text, an unknown project, preference or setting proposal', async () => {
  expect(await code(await server.send('POST', '/api/v1/preferences', { project: server.shop().id }))).toEqual([400, 'invalid']);
  expect(await code(await server.send('POST', '/api/v1/preferences', { text: 'X.' }))).toEqual([404, 'unknownProject']);
  expect(await code(await server.send('PATCH', '/api/v1/preferences/999', { text: 'X.' }))).toEqual([404, 'unknownPreference']);
  expect(await code(await server.send('POST', '/api/v1/preferences/999/accept'))).toEqual([404, 'unknownPreference']);
  expect(await code(await server.send('POST', '/api/v1/setting-proposals/999/take', { where: 'machine' }))).toEqual([404, 'unknownSetting']);
  expect(await code(await server.send('POST', '/api/v1/setting-proposals/999/reject'))).toEqual([404, 'unknownSetting']);
});
