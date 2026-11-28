import { type FocusEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { cn } from 'cn';
import { Button, ExternalLink } from './components/button';
import { Callout, CalloutTitle } from './components/callout';
import { Spinner } from './components/spinner';
import { inApp, onThisMachine, type OsPermission, type OsPermissionState, osPermissions, useHosts } from './hosts/shell';
import { t } from './strings';

export const OS_PERMISSIONS_GUIDE = 'https://seismic.im/docs/macos-permissions/';

const PERMISSIONS: OsPermission[] = ['microphone', 'localNetwork', 'screenRecording', 'accessibility', 'appManagement'];

const ASKED_KEY = 'seismic-os-permissions-asked';
const POLL_MS = 2000;

const readAsked = (): OsPermission[] => {
  try {
    return JSON.parse(localStorage.getItem(ASKED_KEY) ?? '[]') as OsPermission[];
  } catch {
    return [];
  }
};

const mac = () => window.seismicApp?.platform === 'macos';

/** Whether this page may check and ask for the permissions: this machine's page in the Mac app. */
export function useCanGrantOsPermissions(): boolean {
  const hosts = useHosts();
  return inApp() && mac() && onThisMachine(hosts);
}

type States = Partial<Record<OsPermission, OsPermissionState>>;

type RowAction = 'grant' | 'open' | 'check';

/**
 * What a permission's row shows: its mark (granted, missing, or `unknown` where macOS does not say
 * or it was not checked), a word on an unknown one, its button (`action`, none once granted) and a
 * second, quieter one (`also`). As macOS prompts only once, an asked permission's button opens its
 * pane. The local network is checked only by trying it, which asks the first time, so only the
 * owner's click tries it: unknown until then, and Check again stays, also once granted. Refused,
 * it may be waiting for the answer to the prompt that try brought up: Check again comes first.
 * No state (`undefined`): not checked yet, or checked nowhere but on this machine's page.
 */
export function permissionRow(name: OsPermission, known: OsPermissionState | undefined, asked: boolean) {
  const p = t.osPermissions;
  const row = (mark: 'granted' | 'missing' | 'unknown', action: RowAction | null, also: RowAction | null = null, label: string | null = null) => ({ mark, action, also, label });
  if (name === 'localNetwork') {
    if (known === 'granted') return row('granted', null, 'check');
    if (known === 'notGranted' || known === 'denied') return row('missing', 'check', 'open');
    return row('unknown', asked ? 'check' : 'grant', null, known ? p.notChecked : null);
  }
  if (known === 'granted') return row('granted', null);
  const action: RowAction = name === 'appManagement' || known === 'denied' || (asked && known !== undefined && known !== 'notAsked') ? 'open' : 'grant';
  if (known === undefined || known === 'unknown') return row('unknown', action, null, known ? p.unknown : null);
  return row('missing', action);
}

/** What a failed button says on its row: the shell's error code (`noNetwork`, `probeFailed`) or the action that failed. */
export function actionError(name: OsPermission, action: RowAction, error: unknown): string {
  const p = t.osPermissions;
  const code = error instanceof Error ? error.message : String(error);
  if (code === 'noNetwork') return p.noNetwork;
  if (code === 'probeFailed') return p.probeFailed;
  return action === 'open' ? p.openFailed(p.names[name]) : p.askFailed(p.names[name]);
}

const MARKS = { granted: ['✓', 'text-approved'], missing: ['✗', 'text-destructive'], unknown: ['?', 'text-warning'] } as const;

/** The permissions as the shell finds them, checked again every two seconds while the page is in view; none while a check fails, so no earlier answer passes for a current one. */
function useStates(on: boolean) {
  const [states, setStates] = useState<States | null>(null);
  const [asked, setAsked] = useState(readAsked);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      osPermissions.states().then(
        (s) => live && (setStates(s), setFailed(false)),
        (e) => live && (console.error(e), setStates(null), setFailed(true)),
      );
    };
    check();
    const timer = setInterval(check, POLL_MS);
    window.addEventListener('focus', check);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, [on]);
  const markAsked = (name: OsPermission) => {
    const next = [...new Set([...readAsked(), name])];
    try {
      localStorage.setItem(ASKED_KEY, JSON.stringify(next));
    } catch {}
    setAsked(next);
  };
  return { states, asked, failed, markAsked };
}

/**
 * Where focus goes when the focused button leaves its row (granted, say): the next row's button
 * from there on, wrapping round, else the row itself, so the keyboard keeps its place in the list.
 */
function useKeptFocus() {
  const list = useRef<HTMLUListElement>(null);
  const focused = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const was = focused.current;
    const items = [...(list.current?.querySelectorAll<HTMLLIElement>('li[data-permission]') ?? [])];
    if (!was || was.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
    focused.current = null;
    const at = Math.max(0, items.findIndex((li) => li.dataset.permission === was.dataset.row));
    const next = [...items.slice(at), ...items.slice(0, at)].map((li) => li.querySelector<HTMLButtonElement>('button:not(:disabled)')).find(Boolean);
    (next ?? items[at])?.focus();
  });
  const onFocus = (e: FocusEvent) => {
    focused.current = e.target instanceof HTMLButtonElement ? e.target : null;
  };
  return { list, onFocus };
}

/**
 * The macOS permissions with what each is for, whether it is granted, and a button to grant it.
 * Elsewhere than this machine's page in the Mac app (a remote host, a phone, a browser): the
 * list alone, its buttons disabled.
 */
export function OsPermissionList({ onMissing }: { onMissing?: (n: number) => void }) {
  const p = t.osPermissions;
  const canGrant = useCanGrantOsPermissions();
  const { states, asked, failed, markAsked } = useStates(canGrant);
  const [network, setNetwork] = useState<OsPermissionState | null>(null);
  const [busy, setBusy] = useState<{ name: OsPermission; action: RowAction } | null>(null);
  const [errors, setErrors] = useState<Partial<Record<OsPermission, string>>>({});
  const focus = useKeptFocus();
  const known = (name: OsPermission): OsPermissionState | undefined => {
    if (!canGrant || !states) return undefined;
    if (name === 'appManagement') return 'unknown';
    if (name === 'localNetwork') return network ?? 'unknown';
    return states[name];
  };
  const rows = PERMISSIONS.map((name) => ({ name, ...permissionRow(name, known(name), asked.includes(name)) }));
  const missing = rows.filter((r) => r.mark === 'missing').length;
  useEffect(() => onMissing?.(missing), [missing]);
  const act = async (name: OsPermission, action: RowAction) => {
    if (busy) return;
    setBusy({ name, action });
    setErrors(({ [name]: _, ...rest }) => rest);
    try {
      if (action === 'open') await osPermissions.open(name);
      else {
        const found = await osPermissions.ask(name);
        if (name === 'localNetwork') setNetwork(found);
        markAsked(name);
      }
    } catch (e) {
      console.error(e);
      if (name === 'localNetwork' && action !== 'open') setNetwork(null);
      setErrors((all) => ({ ...all, [name]: actionError(name, action, e) }));
    } finally {
      setBusy(null);
    }
  };
  const disabled = !canGrant || !states;
  const button = (name: OsPermission, action: RowAction, main: boolean) => (
    <Button
      size="small"
      variant={!main ? 'ghost' : action === 'grant' ? 'primary' : undefined}
      disabled={disabled}
      data-row={name}
      aria-label={p.buttonNames[action](p.names[name])}
      aria-busy={busy?.name === name && busy.action === action}
      onClick={() => void act(name, action)}
    >
      {busy?.name === name && busy.action === action && <Spinner className="size-3.5" aria-hidden />}
      {{ grant: p.grant, open: p.openSettings, check: p.checkAgain }[action]}
    </Button>
  );
  return (
    <div className="os-permissions grid gap-3">
      {!canGrant && (
        <Callout kind="info" className="os-permissions-remote">
          <Info aria-hidden />
          <CalloutTitle>{p.remote}</CalloutTitle>
        </Callout>
      )}
      {failed && <p className="hint text-destructive" role="alert">{p.failed}</p>}
      <ul ref={focus.list} onFocus={focus.onFocus} className="m-0 p-0 list-none grid gap-px rounded-lg border border-border overflow-hidden">
        {rows.map(({ name, mark, action, also, label }) => (
          <li key={name} data-permission={name} data-mark={mark} tabIndex={-1} className="os-permission grid grid-cols-[16px_1fr_auto] items-center gap-x-2.5 py-2.5 px-3 bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className={cn('c-mark font-bold text-center self-start', MARKS[mark][1])} aria-hidden>
              {MARKS[mark][0]}
            </span>
            <div className="grid gap-0.5 min-w-0">
              <b className="text-sm">
                {p.names[name]}
                <span className="os-permission-status sr-only">: {p.marks[mark]}</span>
              </b>
              <span className="hint">{p.hints[name]}</span>
              {canGrant && name === 'screenRecording' && asked.includes(name) && mark !== 'granted' && <span className="hint">{p.reopen}</span>}
              {name === 'localNetwork' && mark === 'missing' && <span className="hint">{p.networkAnswer}</span>}
              {errors[name] && (
                <span className="os-permission-error hint text-destructive" role="alert">
                  {errors[name]}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {action === null && <span className="os-permission-granted text-xs text-approved" aria-hidden>{p.granted}</span>}
              {label && <span className="os-permission-state text-xs text-muted-foreground">{label}</span>}
              {also && button(name, also, false)}
              {action && button(name, action, true)}
            </div>
          </li>
        ))}
      </ul>
      <ExternalLink className="text-sm justify-self-start" href={OS_PERMISSIONS_GUIDE}>
        {p.guide}
      </ExternalLink>
    </div>
  );
}
