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
  const [discoveryAttempt, setDiscoveryAttempt] = useState(0);
  const [unwatched, setUnwatched] = useState<string>();
  const failedWatch = useRef<string | undefined>(undefined);
  const discovered = useRef<boolean | undefined>(undefined);
  const starting = useRef(false);
  const generation = useRef(0);
  const recheckPending = useRef(false);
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
      if (starting.current) {
        discovered.current = undefined;
        setChecking(true);
      }
      starting.current = false;
      setBusy(false);
      recheckPending.current = true;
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
        recheckPending.current = false;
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
  }, [token, show, offline, discoveryAttempt]);
  const { sessionId, running, expiresAt } = view;
  useEffect(() => {
    if (!token || !sessionId || running || offline) return;
    let live = true;
    let recovering = failedWatch.current === sessionId;
    let stream: EventSource;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const revalidate = async (connection: EventSource) => {
      const observed = generation.current;
      const connected = () => live && stream === connection && connection.readyState === EventSource.OPEN;
      const retry = () => { timer = setTimeout(() => void revalidate(connection), 1000); };
      try {
        const status = await requestLogin('status', { sessionId });
        if (!connected()) return;
        if (generation.current !== observed) return retry();
        recheckPending.current = false;
        if (!status.sessionId) clear(sessionId);
        else show(status);
        recovering = false;
        failedWatch.current = undefined;
        setUnwatched(undefined);
        setStatusUnavailable(false);
      } catch (e) {
        if (!connected()) return;
        if (accessLost(e)) {
          clear(sessionId);
          setError(failText(e));
        } else retry();
      }
    };
    const connect = () => {
      const connection = stream = new EventSource(`/api/v1/machine/claude-login?watch=${encodeURIComponent(sessionId)}`);
      connection.onopen = () => { if (recovering) void revalidate(connection); };
      connection.onmessage = () => {
        connection.close();
        if (!live) return;
        clear(sessionId);
        failedWatch.current = undefined;
        setUnwatched(undefined);
        setStatusUnavailable(false);
      };
      connection.onerror = () => {
        connection.close();
        if (!live) return;
        clearTimeout(timer);
        recovering = true;
        failedWatch.current = sessionId;
        setUnwatched(sessionId);
        timer = setTimeout(connect, 1000);
      };
    };
    connect();
    return () => {
      live = false;
      stream.close();
      clearTimeout(timer);
    };
  }, [token, sessionId, running, offline, clear, show]);
  useEffect(() => {
    if (!sessionId || expiresAt === undefined) return;
    const timer = setTimeout(() => {
      generation.current++;
      recheckPending.current = false;
      starting.current = false;
      setBusy(false);
      setView(idleLogin);
      setInput('');
      setError(t.error.claudeLoginEnded);
    }, Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [sessionId, expiresAt]);
  useEffect(() => {
    if (!sessionId || (!running && !recheckPending.current) || busy || checking || offline) return;
    let live = true;
    const observed = generation.current;
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      try {
        const status = await requestLogin('status', { sessionId });
        if (!live || generation.current !== observed) return;
        recheckPending.current = false;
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
          recheckPending.current = false;
          setView(idleLogin);
          setInput('');
          return;
        }
        setView((previous) => ({ ...previous, output: '', canSaveToken: undefined }));
      }
      timer = setTimeout(read, 1000);
    };
    timer = setTimeout(read, recheckPending.current ? 0 : 1000);
    return () => { live = false; clearTimeout(timer); };
  }, [sessionId, running, busy, checking, offline, show]);
  const act = async (action: 'start' | 'input' | 'stop') => {
    if (busy || checking || saving || offline || (action === 'input' && (view.inputSent || statusUnavailable))) return;
    const observed = ++generation.current;
    starting.current = action === 'start' && !view.terminalOnly;
    setBusy(true); setError('');
    try {
      if (action === 'start' && view.terminalOnly) {
        setTerminal(await loginMachineItem('needed', 'claudeLogin', token));
        return;
      }
      const status = await requestLogin(action, { input: action === 'input' ? input : undefined, token, sessionId });
      if (action === 'stop' && sessionId) clear(sessionId);
      if (generation.current !== observed) return;
      recheckPending.current = false;
      show(status);
      setStatusUnavailable(false);
      setInput('');
    } catch (e) {
      if (generation.current !== observed) return;
      if (starting.current && (!(e instanceof ApiError) || !e.code)) {
        discovered.current = undefined;
        setChecking(true);
        setDiscoveryAttempt((attempt) => attempt + 1);
      }
      if (accessLost(e) || (e instanceof ApiError && e.code === 'claudeLoginEnded')) {
        setView(idleLogin);
        setInput('');
      }
      setError(failText(e));
    }
    finally {
      if (generation.current === observed) {
        starting.current = false;
        setBusy(false);
      }
    }
  };
  const watchingFailed = !!sessionId && unwatched === sessionId;
  const visible = offline || watchingFailed ? { ...view, output: '', canSaveToken: undefined } : view;
  const { output, links } = claudeLoginOutput(visible.output);
  const locked = checking || busy || saving || offline || httpsRequired;
  const tokenForm = !httpsRequired && children?.(visible, locked || statusUnavailable || watchingFailed, clear);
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
    {(offline || watchingFailed || error) && <p className="text-destructive" role="alert">{offline || watchingFailed ? t.offlineError : error}</p>}
    {visible.canSaveToken ? <div className="flex flex-wrap items-center gap-2">{tokenForm}{discard}</div> : <>{discard}{tokenForm}</>}
  </div>;
}
