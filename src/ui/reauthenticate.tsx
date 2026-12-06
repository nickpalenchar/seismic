import { useId, useState } from 'react';
import type { ClaudeLoginView } from '../core/login';
import { ApiError } from './api';
import { saveMachineToken } from './clients/seismic';
import { failText, t } from './strings';
import { Button } from './components/button';
import { Input } from './components/input';
import { ClaudeLogin } from './components/claudeLogin';

const reauthClass = 'reauthenticate flex flex-wrap items-center gap-x-3 gap-y-2 mt-2.5 [--button-bg:var(--card)] [&>div]:basis-full [&_code]:[overflow-wrap:anywhere] [&_code]:whitespace-normal';

/** A one-purpose Claude login session that also works when Seismic is viewed remotely. */
export function Reauthenticate({ start = false, token = false }: { start?: boolean; token?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [pasted, setPasted] = useState('');
  const [saved, setSaved] = useState(false);
  const tokenField = useId();
  const save = async (view: ClaudeLoginView, clear: (sessionId: string) => void) => {
    setBusy(true);
    try {
      await saveMachineToken({ sessionId: view.sessionId, token: view.canSaveToken ? undefined : pasted.trim() });
      if (view.sessionId) clear(view.sessionId);
      setPasted('');
      setSaved(true);
      setStatus('');
    } catch (e) {
      if (view.sessionId && e instanceof ApiError && e.code === 'claudeLoginEnded') clear(view.sessionId);
      setStatus(failText(e));
    }
    finally { setBusy(false); }
  };
  if (saved) return <div className={reauthClass}><div className="hint" role="status">{t.setup.tokenSaved(start)}</div></div>;
  return <div className={reauthClass}>
    {token && <div className="hint">{t.setup.tokenWhy}</div>}
    <ClaudeLogin token={token} saving={busy}>
      {(view, blocked, clear) => token && <form className="flex flex-col gap-1.5 [&_input]:flex-1 [&_input]:min-w-0" onSubmit={(e) => { e.preventDefault(); if (!blocked && (view.canSaveToken || pasted.trim())) void save(view, clear); }}>
        {view.canSaveToken ? <div><Button size="small" type="submit" disabled={blocked}>{t.setup.saveGeneratedToken}</Button></div> : <>
          <label className="hint" htmlFor={tokenField}>{t.setup.pasteToken}</label>
          <div className="flex items-center gap-2 my-1">
            <Input id={tokenField} type="password" autoComplete="off" spellCheck={false} placeholder={t.setup.tokenPlaceholder} value={pasted} onChange={(e) => setPasted(e.target.value)} />
            <Button size="small" type="submit" disabled={blocked || !pasted.trim()}>{t.setup.saveToken}</Button>
          </div>
        </>}
        {status && <span className="text-destructive" role="alert">{status}</span>}
      </form>}
    </ClaudeLogin>
    {!token && <div className="hint">{start ? t.setup.startAfterReauthenticate : t.setup.afterReauthenticate}</div>}
  </div>;
}
