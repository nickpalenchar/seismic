import { useEffect, useState } from 'react';
import { interactiveClaudeLogin, type ClaudeLoginView } from '../clients/seismic';
import { failText, t } from '../strings';
import { Button } from './button';
import { Input } from './input';

const clean = (s: string) => s.replace(/\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '').replace(/\r\n?/g, '\n');
const links = (s: string) => s.match(/https:\/\/[^\s<>"']+/g)?.map((url) => url.replace(/[),.;]+$/, '')).filter((url) => {
  try { return new URL(url).protocol === 'https:'; } catch { return false; }
}) ?? [];

/** An interactive Claude process, with no shell and no command field exposed to the browser. */
export function ClaudeLogin({ token = false }: { token?: boolean }) {
  const [view, setView] = useState<ClaudeLoginView>({ output: '', running: false });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let live = true;
    const read = () => void interactiveClaudeLogin('status').then((v) => { if (live) setView(v); }, (e) => { if (live) setError(failText(e)); });
    const timer = setInterval(read, 1000);
    return () => { live = false; clearInterval(timer); };
  }, [open]);
  const act = async (action: 'start' | 'input' | 'stop') => {
    setBusy(true); setError('');
    try {
      setView(await interactiveClaudeLogin(action, action === 'input' ? input : undefined, token));
      if (action === 'input') setInput('');
    } catch (e) { setError(failText(e)); }
    finally { setBusy(false); }
  };
  const output = clean(view.output);
  return <div className="basis-full min-w-0 space-y-2">
    <Button size="small" onClick={() => { setOpen(true); void act('start'); }} disabled={busy || view.running}>{token ? t.setup.newToken : t.setup.loginHere}</Button>
    {open && <div className="space-y-2">
      <p className="hint">{token ? t.setup.tokenLoginHint : t.setup.loginHereHint}</p>
      {links(output).map((url) => <a className="block break-all text-primary underline" key={url} href={url} target="_blank" rel="noopener noreferrer">{t.setup.openLoginPage}</a>)}
      {(output || !error) && <pre role="status" className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-card p-3 text-xs select-text">{output || t.setup.loginStarting}</pre>}
      {view.running && <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void act('input'); }}>
        <Input className="min-w-48 flex-1" aria-label={t.setup.loginResponse} placeholder={t.setup.loginResponse} value={input} onChange={(e) => setInput(e.target.value)} autoComplete="off" spellCheck={false} />
        <Button size="small" type="submit" disabled={busy || !input.trim()}>{t.setup.sendLoginResponse}</Button>
        <Button size="small" type="button" variant="ghost" onClick={() => void act('stop')}>{t.setup.cancelLogin}</Button>
      </form>}
      {error && <p className="text-destructive" role="alert">{error}</p>}
    </div>}
  </div>;
}
