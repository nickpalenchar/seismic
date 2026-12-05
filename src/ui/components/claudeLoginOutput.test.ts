import { expect, test } from 'bun:test';
import { claudeLoginOutput } from './claudeLoginOutput';

test.each(['\x07', '\x1b\\', '\x9c'])('preserves the OSC 8 URL when the display wraps (%p)', (end) => {
  const prefix = 'https://claude.ai/oauth/authorize?code=true';
  const target = `${prefix}&redirect_uri=https%3A%2F%2Fexample.com&state=example.`;
  const fixture = `Open \x1b]8;id=sign-in;${target}${end}\x1b[4m${prefix}\r\n  &redirect_uri=...\x1b[0m\x1b]8;;${end}\r\nPaste code here.`;
  expect(claudeLoginOutput(fixture)).toEqual({
    output: `Open ${prefix}\n  &redirect_uri=...\nPaste code here.`,
    links: [target],
  });
});

test('keeps plain HTTPS links and deduplicates repeated OSC links or their printed prefixes', () => {
  const target = 'https://claude.ai/oauth/authorize?state=example';
  const plain = 'https://example.com/help';
  const fixture = `${target.split('?')[0]}\n\x9d8;;${target}\x9cOpen Claude\x9d8;;\x9c\nVisit (${plain}).\n${plain}\n${target}`;
  expect(claudeLoginOutput(fixture).links).toEqual([target, plain]);
});

test('ignores incomplete OSC commands and disallowed destinations, even with URL labels', () => {
  expect(claudeLoginOutput('Waiting\x1b]8;;https://claude.ai/oauth/auth').links).toEqual([]);
  const fixture = 'Open \x1b]8;;javascript:alert(1)\x07https://claude.ai/oauth/authorize\x1b]8;;\x07';
  expect(claudeLoginOutput(fixture).links).toEqual([]);
});
