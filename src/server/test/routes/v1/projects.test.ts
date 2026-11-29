import { expect, test } from 'bun:test';
import { useChatServer } from '../../helpers/chatServer';

const server = useChatServer();

test('lists the running projects as they show themselves', async () => {
  const { projects } = (await (await server.send('GET', '/api/v1/projects')).json()) as { projects: { id: string; name: string }[] };
  expect(projects.map((project) => project.id)).toEqual([server.shop().id, server.website().id]);
});
