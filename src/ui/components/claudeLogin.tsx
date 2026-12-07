import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import type { ClaudeLoginView } from '../../core/login';
import { ApiError } from '../api';
import { interactiveClaudeLogin, loginMachineItem } from '../clients/seismic';
import { failText, t } from '../strings';
import { Button } from './button';
import { claudeLoginOutput } from './claudeLoginOutput';
import { Input } from './input';

type LoginPanelView = ClaudeLoginView & { expiresAt?: number };
const idleLogin: LoginPanelView = { output: '', running: false };

function accessLost(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'notPaired' || error.code === 'notOwner');
}

/** Translates the server's remaining lifetime without relying on synchronized clocks. */
async function requestLogin(...args: Parameters<typeof interactiveClaudeLogin>): Promise<LoginPanelView> {
  const requestedAt = Date.now();
  const status = await interactiveClaudeLogin(...args);
  if (status.expiresInMs === undefined) return status;
  const expiresAt = requestedAt + status.expiresInMs;
  return expiresAt > Date.now() ? { ...status, expiresAt } : idleLogin;
}

/** An interactive Claude process, with no shell and no command field exposed to the browser. */
export function ClaudeLogin({ token = false, saving = false, children }: { token?: boolean; saving?: boolean; children?: (view: ClaudeLoginView, blocked: boolean, clear: (sessionId: string) => void) => ReactNode }) {
  const [view, setView] = useState(idleLogin);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const [statusUnavailable, setStatusUnavailable] = useState(false);
  const [httpsRequired, setHttpsRequired] = useState(false);
  const discovered = useRef<boolean | undefined>(undefined);
  const generation = useRef(0);
  const recheck = useRef(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [terminal, setTerminal] = useState<{ opened: boolean; command: string }>();
  const cleared = useRef(new Set<string>());
  const clear = useCallback((id: string) => {
    cleared.current.add(id);
    setView((previous) => previous.sessionId === id ? idleLogin : previous);
  }, []);
  const show = useCallback((status: LoginPanelView) => {
    setView(() => status.sessionId && cleared.current.has(status.sessionId) ? idleLogin : status);
  }, []);
  useEffect(() => {
    const disconnected = () => {
      generation.current++;
      recheck.current = true;
      setOffline(true);
      setStatusUnavailable(true);
      setView((previous) => ({ ...previous, output: '', canSaveToken: undefined }));
    };
    const connected = () => setOffline(false);
    window.addEventListener('offline', disconnected);
    window.addEventListener('online', connected);
    return () => {
      window.removeEventListener('offline', disconnected);
      window.removeEventListener('online', connected);
    };
  }, []);
  useEffect(() => {
    if (offline || discovered.current === token) return;
    let live = true;
    const observed = generation.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setChecking(true);
    const read = async () => {
      try {
        const status = await requestLogin('status', { token });
        if (!live || generation.current !== observed) return;
        discovered.current = token;
        show(status);
        setStatusUnavailable(false);
        setError('');
        setChecking(false);
      } catch (e) {
        if (!live || generation.current !== observed) return;
        const insecure = e instanceof ApiError && e.code === 'claudeRenewalHttps';
        setView(idleLogin);
        setStatusUnavailable(true);
        setHttpsRequired(insecure);
        setError(failText(e));
        if (accessLost(e) || insecure) setChecking(false);
        else timer = setTimeout(read, 1000);
      }
    };
    void read();
    return () => { live = false; clearTimeout(timer); };
  }, [token, show, offline]);
  const { sessionId, running, expiresAt } = view;
  useEffect(() => {
    if (!token || !sessionId || running || offline) return;
    const stream = new EventSource(`/api/v1/machine/claude-login?watch=${encodeURIComponent(sessionId)}`);
    stream.onmessage = () => {
      stream.close();
      clear(sessionId);
    };
    return () => stream.close();
  }, [token, sessionId, running, offline, clear]);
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
    if (!sessionId || (!running && !recheck.current) || busy || checking || offline) return;
    let live = true;
    const observed = generation.current;
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      try {
        const status = await requestLogin('status', { sessionId });
        if (!live || generation.current !== observed) return;
        show(status);
        setStatusUnavailable(false);
        if (!status.sessionId) setInput('');
        setError(status.sessionId ? '' : t.error.claudeLoginEnded);
        if (!status.running) return;
      } catch (e) {
        if (!live || generation.current !== observed) return;
        setStatusUnavailable(true);
        setError(failText(e));
        if (accessLost(e)) {
          setView(idleLogin);
          setInput('');
          return;
        }
        setView((previous) => ({ ...previous, output: '', canSaveToken: undefined }));
      }
      timer = setTimeout(read, 1000);
    };
    timer = setTimeout(read, recheck.current ? 0 : 1000);
    recheck.current = false;
    return () => { live = false; clearTimeout(timer); };
  }, [sessionId, running, busy, checking, offline, show]);
  const act = async (action: 'start' | 'input' | 'stop') => {
    if (busy || checking || saving || offline || (action === 'input' && (view.inputSent || statusUnavailable))) return;
    const observed = ++generation.current;
    setBusy(true); setError('');
    try {
      if (action === 'start' && view.terminalOnly) {
        setTerminal(await loginMachineItem('needed', 'claudeLogin', token));
        return;
      }
      const status = await requestLogin(action, { input: action === 'input' ? input : undefined, token, sessionId });
      if (action === 'stop' && sessionId) clear(sessionId);
      if (generation.current !== observed) return;
      show(status);
      setStatusUnavailable(false);
      setInput('');
    } catch (e) {
      if (generation.current !== observed) return;
      if (accessLost(e) || (e instanceof ApiError && e.code === 'claudeLoginEnded')) {
        setView(idleLogin);
        setInput('');
      }
      setError(failText(e));
    }
    finally { setBusy(false); }
  };
  const visible = offline ? idleLogin : view;
  const { output, links } = claudeLoginOutput(visible.output);
  const locked = checking || busy || saving || offline || httpsRequired;
  const tokenForm = !httpsRequired && children?.(visible, locked || statusUnavailable, clear);
  const discard = sessionId && token && !running && <Button size="small" variant="ghost" disabled={locked} onClick={() => void act('stop')}>{t.setup.dismissRenewal}</Button>;
  return <div className="basis-full min-w-0 space-y-2">
    <Button size="small" onClick={() => void act('start')} disabled={locked || running || (token && !!sessionId)}>{view.terminalOnly ? (token ? t.setup.renewOnHost : t.setup.loginOnHost) : (token ? t.setup.newToken : t.setup.loginHere)}</Button>
    {view.terminalOnly && <p className="hint">{t.setup.claudeHostTerminal}</p>}
    {terminal && !terminal.opened && <p className="hint">{t.setup.noTerminal} <code>{terminal.command}</code></p>}
    {visible.canSaveToken ? <p className="hint" role="status">{t.setup.tokenReady}</p> : visible.sessionId && <div className="space-y-2">
      {running && !view.starting && <>
        <p className="hint">{token ? t.setup.tokenLoginHint : t.setup.loginHereHint}</p>
        {links.map((url) => <a className="block break-all text-primary underline" key={url} href={url} target="_blank" rel="noopener noreferrer">{t.setup.openLoginPage}</a>)}
      </>}
      {output ? <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-card p-3 text-xs select-text">{output}</pre> :
        running && !statusUnavailable && <p role="status">{t.setup.loginStarting}</p>}
      {view.running && <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void act('input'); }}>
        {!view.starting && (view.inputSent ? <span className="hint" role="status">{t.setup.loginResponseSent}</span> : <>
          <Input className="min-w-48 flex-1" aria-label={t.setup.loginResponse} placeholder={t.setup.loginResponse} value={input} onChange={(e) => setInput(e.target.value)} autoComplete="off" spellCheck={false} disabled={locked || statusUnavailable} />
          <Button size="small" type="submit" disabled={locked || statusUnavailable || !input.trim()}>{t.setup.sendLoginResponse}</Button>
        </>)}
        <Button size="small" type="button" variant="ghost" disabled={locked} onClick={() => void act('stop')}>{t.setup.cancelLogin}</Button>
      </form>}
    </div>}
    {(offline || error) && <p className="text-destructive" role="alert">{offline ? t.offlineError : error}</p>}
    {visible.canSaveToken ? <div className="flex flex-wrap items-center gap-2">{tokenForm}{discard}</div> : <>{discard}{tokenForm}</>}
  </div>;
}
