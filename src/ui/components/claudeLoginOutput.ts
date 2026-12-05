const terminalControl = /\x1b\[[0-?]*[ -/]*[@-~]|(?:\x1b\]|\x9d)([^\x07\x1b\x9c]*)(\x07|\x1b\\|\x9c|\x1b?$)/g;

function isHttpsLink(target: string): boolean {
  if (!/^https:\/\//i.test(target) || /[\s\x00-\x1f\x7f-\x9f]/.test(target)) return false;
  try { return new URL(target).protocol === 'https:'; } catch { return false; }
}

/** Uses OSC 8 destinations so a wrapped terminal label cannot become a shortened sign-in link. */
export function claudeLoginOutput(transcript: string): { output: string; links: string[] } {
  const destinations = new Set<string>();
  let output = '';
  let plain = '';
  let inLabel = false;
  let offset = 0;
  for (const match of transcript.matchAll(terminalControl)) {
    const text = transcript.slice(offset, match.index);
    output += text;
    if (!inLabel) plain += text;
    offset = match.index + match[0].length;

    const [, command, terminator] = match;
    const hyperlink = command && /^8;[^;]*;(.*)$/s.exec(command);
    if (hyperlink) {
      const target = hyperlink[1]!;
      inLabel = !!target;
      plain += ' ';
      if (terminator && terminator !== '\x1b' && isHttpsLink(target)) destinations.add(target);
    }
  }
  const tail = transcript.slice(offset);
  output += tail;
  if (!inLabel) plain += tail;
  const targets = [...destinations];
  const fallback = (plain.match(/https:\/\/[^\s<>"']+/gi) ?? [])
    .map((url) => url.replace(/[),.;]+$/, ''))
    .filter((url) => isHttpsLink(url) && !targets.some((target) => target.startsWith(url)));
  return { output: output.replace(/\r\n?/g, '\n'), links: [...new Set([...targets, ...fallback])] };
}
