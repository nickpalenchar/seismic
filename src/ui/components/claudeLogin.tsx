import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { ClaudeLoginView } from '../../core/login';
import { ApiError } from '../api';
import { interactiveClaudeLogin } from '../clients/seismic';
import { failText, t } from '../strings';
import { Button } from './button';
import { claudeLoginOutput } from './claudeLoginOutput';
import { Input } from './input';

type LoginPanelView = ClaudeLoginView & { expiresAt?: number };
const idleLogin: LoginPanelView = { output: '', running: false };

/** Translates the server's remaining lifetime without relying on synchronized clocks. */
async function requestLogin(...args: Parameters<typeof interactiveClaudeLogin>): Promise<LoginPanelView> {
  const requestedAt = Date.now();
  const status = await interactiveClaudeLogin(...args);
  if (status.expiresInMs === undefined) return status;
  const expiresAt = requestedAt + status.expiresInMs;
  return expiresAt > Date.now() ? { ...status, expiresAt } : idleLogin;
}

/** An interactive Claude process, with no shell and no command field exposed to the browser. */
export function ClaudeLogin({ token = false, children }: { token?: boolean; children?: (view: ClaudeLoginView) => ReactNode }) {
  const [view, setView] = useState(idleLogin);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setChecking(true);
    void requestLogin('status', { token }).then(
      (status) => { if (live) setView(status); },
      (e) => { if (live) setError(failText(e)); },
    ).finally(() => { if (live) setChecking(false); });
    return () => { live = false; };
  }, [token]);
  const { sessionId, running, expiresAt } = view;
  useEffect(() => {
    if (!sessionId || expiresAt === undefined) return;
    const timer = setTimeout(() => {
      generation.current++;
      setView(idleLogin);
      setInput('');
      setError(t.error.claudeLoginEnded);
    }, Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [sessionId, expiresAt]);
  useEffect(() => {
    if (!sessionId || !running || busy || checking) return;
    let live = true;
    const observed = generation.current;
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      try {
        const status = await requestLogin('status', { sessionId });
        if (!live || generation.current !== observed) return;
        setView(status);
        if (!status.sessionId) setInput('');
        setError(status.sessionId ? '' : t.error.claudeLoginEnded);
        if (!status.running) return;
      } catch (e) {
        if (!live || generation.current !== observed) return;
        setView((previous) => ({ ...previous, output: '', canSaveToken: undefined }));
        setError(failText(e));
      }
      timer = setTimeout(read, 1000);
    };
    timer = setTimeout(read, 1000);
    return () => { live = false; clearTimeout(timer); };
  }, [sessionId, running, busy, checking]);
  const act = async (action: 'start' | 'input' | 'stop') => {
    generation.current++;
    setBusy(true); setError('');
    try {
      setView(await requestLogin(action, { input: action === 'input' ? input : undefined, token, sessionId }));
      setInput('');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'claudeLoginEnded') {
        setView(idleLogin);
        setInput('');
      }
      setError(failText(e));
    }
    finally { setBusy(false); }
  };
  const { output, links } = claudeLoginOutput(view.output);
  const discard = sessionId && token && !running && <Button size="small" variant="ghost" disabled={busy} onClick={() => void act('stop')}>{t.setup.dismissRenewal}</Button>;
  return <div className="basis-full min-w-0 space-y-2">
    <Button size="small" onClick={() => void act('start')} disabled={checking || busy || view.running || view.canSaveToken}>{token ? t.setup.newToken : t.setup.loginHere}</Button>
    {view.canSaveToken ? <p className="hint" role="status">{t.setup.tokenReady}</p> : sessionId && <div className="space-y-2">
      <p className="hint">{token ? t.setup.tokenLoginHint : t.setup.loginHereHint}</p>
      {links.map((url) => <a className="block break-all text-primary underline" key={url} href={url} target="_blank" rel="noopener noreferrer">{t.setup.openLoginPage}</a>)}
      {(output || !error) && <pre role="status" className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-card p-3 text-xs select-text">{output || t.setup.loginStarting}</pre>}
      {view.running && <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void act('input'); }}>
        <Input className="min-w-48 flex-1" aria-label={t.setup.loginResponse} placeholder={t.setup.loginResponse} value={input} onChange={(e) => setInput(e.target.value)} autoComplete="off" spellCheck={false} />
        <Button size="small" type="submit" disabled={busy || !input.trim()}>{t.setup.sendLoginResponse}</Button>
        <Button size="small" type="button" variant="ghost" disabled={busy} onClick={() => void act('stop')}>{t.setup.cancelLogin}</Button>
      </form>}
    </div>}
    {error && <p className="text-destructive" role="alert">{error}</p>}
    {view.canSaveToken ? <div className="flex flex-wrap items-center gap-2">{children?.(view)}{discard}</div> : <>{discard}{children?.(view)}</>}
  </div>;
}
