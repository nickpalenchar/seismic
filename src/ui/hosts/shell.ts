




import { useSyncExternalStore } from 'react';
import { goTo, pushAddress } from '../address';
import { holdLeaving, leave } from '../leaving';
import { t } from '../strings';

export interface Host {
  id: string;
  
  name: string;
  
  origin: string | null;
  local: boolean;
  setUp?: boolean;
  
  open: boolean;
}

export interface HostList {
  
  current: string | null;
  
  problem: string | null;
  list: Host[];
}


export const LOCAL = 'local';

export const HOSTS_PATH = '/hosts';

type HostPageAction = 'ask' | 'commit' | 'cancel';
type HostPageResult = 'waiting' | 'pending' | 'ready' | 'opened' | 'cancelled';

declare global {
  interface Window {
    
    seismicHostPage?: (page: string, id: string, action: HostPageAction) => HostPageResult;
  }
}

type Tauri = { invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T> };
const tauri = () => (window as unknown as { __TAURI_INTERNALS__?: Tauri }).__TAURI_INTERNALS__;

/** Whether the page is in the desktop app's window, whose shell keeps the hosts. */
export const inApp = () => !!window.seismicApp && !!tauri();

/** A shell command; its error is the shell's code (desktop/src/hosts/commands.rs). */
const call = <T = void>(cmd: string, args?: Record<string, unknown>): Promise<T> => {
  const app = tauri();
  return app ? app.invoke<T>(cmd, args) : Promise.reject(new Error('not in the app'));
};

/**
 * A remote Seismic's page in an app of an earlier version, whose shell knows the hosts by their
 * former name, desks: `hosts` and `open_host` there are `desks` and `open_desk`, at `/workspaces`.
 */
const unknownCommand = (e: unknown) => /not allowed|not found/i.test(e instanceof Error ? e.message : String(e));
const orFormer = <T>(now: () => Promise<T>, former: () => Promise<T>) => now().catch((e) => (unknownCommand(e) ? former() : Promise.reject(e)));
const formerPage = (page: string) => page.replace(HOSTS_PATH, '/workspaces');

let pairing = false;
const pairingListeners = new Set<() => void>();
const subscribePairing = (listener: () => void) => {
  pairingListeners.add(listener);
  return () => { pairingListeners.delete(listener); };
};

export const usePairing = () => useSyncExternalStore(subscribePairing, () => pairing);

/** Keep the initiating form in view until pairing either switches hosts or returns its result. */
async function whilePairing<T>(run: () => Promise<T>): Promise<T> {
  if (pairing) throw new Error('window');
  const release = holdLeaving(() => true, true);
  pairing = true;
  pairingListeners.forEach((tell) => tell());
  try {
    return await run();
  } finally {
    release();
    pairing = false;
    pairingListeners.forEach((tell) => tell());
  }
}

export const hosts = {
  list: () => orFormer(() => call<HostList>('hosts'), () => call<HostList>('desks')),
  /** Shows host `id` in the window; this machine's at `page`, its hosts page, where given. */
  open: (id: string, page?: string) => orFormer(
    () => call('open_host', page ? { id, page } : { id }),
    () => call('open_desk', page ? { id, page: formerPage(page) } : { id }),
  ),
  /** Pairs with the Seismic at `address` by the code of its "Connect a device", and keeps it on the list. */
  add: (address: string, code: string, name: string) => whilePairing(() => call<{ id: string; opened: boolean }>('add_host', { address, code, name: name.trim() || null })),
  /** Blank gives it back its default name. */
  rename: (id: string, name: string) => call('rename_host', { id, name }),
  /** Pairs again by a new code, at a new `address` where it moved. */
  pair: (id: string, code: string, address?: string) => whilePairing(() => call<{ opened: boolean }>('pair_host', address ? { id, code, address } : { id, code })),
  remove: (id: string) => call('remove_host', { id }),
};



export type OsPermission = 'microphone' | 'localNetwork' | 'screenRecording' | 'accessibility' | 'appManagement';
export type OsPermissionState = 'granted' | 'denied' | 'notAsked' | 'notGranted' | 'unknown';

export const osPermissions = {
  /** All but Local Network and App Management, which macOS has no check for that asks nothing. */
  states: () => call<Record<Exclude<OsPermission, 'localNetwork' | 'appManagement'>, OsPermissionState>>('os_permissions'),
  /** The system's prompt; Local Network answers what its datagram found (or fails `noNetwork`). */
  ask: (name: OsPermission) => call<OsPermissionState | null>('ask_os_permission', { name }),
  /** Its pane in System Settings. */
  open: (name: OsPermission) => call('open_os_permission', { name }),
};

let shown: HostList | null = null;
let failed = false;
let reads = 0;
const listeners = new Set<() => void>();
const told = () => listeners.forEach((l) => l());

/** Reads the list again; only the latest read's answer counts. */
export function readHosts() {
  const n = ++reads;
  hosts.list().then(
    (l) => n === reads && ((shown = l), (failed = false), told()),
    (e) => n === reads && (console.error(e), (failed = true), told()),
  );
}

function subscribe(listener: () => void) {
  if (!listeners.size && inApp()) {
    addEventListener('seismic-hosts', readHosts);
    addEventListener('seismic-desks', readHosts);
    readHosts();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      removeEventListener('seismic-hosts', readHosts);
      removeEventListener('seismic-desks', readHosts);
    }
  };
}

/** The hosts, null outside the app, until the shell answered, and where it has no hosts. */
export function useHosts(): HostList | null {
  return useSyncExternalStore(subscribe, () => shown);
}

/** Whether the last read of the list failed. */
export function useHostsFailed(): boolean {
  return useSyncExternalStore(subscribe, () => failed);
}

/** The host the page is of. */
export const currentHost = (all: HostList | null) => all?.list.find((d) => d.id === all.current);

/** Whether the page is this machine's Seismic in the app: the one that may change the list. */
export const onThisMachine = (all: HostList | null) => all?.current === LOCAL;

/**
 * Whether the page is this machine's Seismic in the Mac app: what concerns the Mac itself (its
 * permissions, which server the app may show) is decided there, not by a remote host's platform.
 */
export function useOnThisMac(): boolean {
  const hosts = useHosts();
  return inApp() && window.seismicApp?.platform === 'macos' && onThisMachine(hosts);
}

/**
 * Goes to this machine's hosts page (`query`: `?new`, `?edit=<id>`): in place on this
 * machine's page, else the window switches there.
 */
export function openHosts(all: HostList | null, query = '') {
  const path = `${HOSTS_PATH}${query}`;
  if (onThisMachine(all)) {
    if (pairing) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      leave(() => {
        showHosts(path);
        resolve(true);
      }, path, () => resolve(false));
    });
  }
  return hosts.open(LOCAL, path).then(() => true);
}

function showHosts(path: string) {
  rememberBack();
  pushAddress(path);
}

const BACK = 'seismic-hosts-back';
/** Where the hosts page's "Back" leads: the page it was opened from. */
function rememberBack() {
  if (location.pathname === HOSTS_PATH) return;
  try {
    sessionStorage.setItem(BACK, `${location.pathname}${location.search}`);
  } catch {}
}
export function backFromHosts() {
  let to = '/';
  try {
    to = sessionStorage.getItem(BACK) ?? '/';
    sessionStorage.removeItem(BACK);
  } catch {}
  goTo(to.startsWith(HOSTS_PATH) ? '/' : to);
}

/**
 * The shell sends this machine's page shown already to its hosts page (menu, a remote page's
 * switcher). `/workspaces`, the page's former path, where a window an earlier version placed may
 * open, becomes the hosts page.
 */
export function followShell() {
  if (location.pathname === '/workspaces') history.replaceState(history.state, '', `${HOSTS_PATH}${location.search}`);
  if (!inApp()) {
    
    if (location.pathname === HOSTS_PATH) history.replaceState(history.state, '', '/');
    return;
  }
  let request: { id: string; from: string; decision: HostPageResult; controller: AbortController } | undefined;
  window.seismicHostPage = (page, id, action) => {
    if (action === 'cancel') {
      if (request?.id === id) {
        request.controller.abort();
        request.decision = 'cancelled';
      }
      return 'cancelled';
    }
    if (pairing || !(page === HOSTS_PATH || page.startsWith(`${HOSTS_PATH}?`))) return 'waiting';
    if (request?.id !== id) {
      if (action !== 'ask') return 'waiting';
      request?.controller.abort();
      const next = { id, from: location.href, decision: 'pending' as HostPageResult, controller: new AbortController() };
      request = next;
      leave(() => { next.decision = 'ready'; }, page, () => { next.decision = 'cancelled'; }, next.controller.signal);
    }
    if (action === 'commit' && request.decision === 'ready') {
      if (request.from !== location.href) return 'cancelled';
      showHosts(page);
      request.decision = 'opened';
    }
    return request.decision;
  };
}

/** A pasted pairing link (`https://studio…/pair?code=482913`) as its address and code. */
export function fromPairingLink(text: string): { address: string; code: string } | null {
  try {
    const url = new URL(text.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const code = url.searchParams.get('code');
    return url.pathname === '/pair' && code && /^\d{6}$/.test(code) ? { address: url.origin, code } : null;
  } catch {
    return null;
  }
}

/** The address as an origin, with `https://` where none is written (as `tailscale serve` gives it); null for no address. */
export function originOf(text: string): string | null {
  const a = text.trim();
  if (!a) return null;
  try {
    const url = new URL(a.includes('://') ? a : `https://${a}`);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname ? url.origin : null;
  } catch {
    return null;
  }
}

/** What the shell's error `e` says to the owner, about the address `address`. */
export function hostError(e: unknown, address = ''): string {
  const code = e instanceof Error ? e.message : String(e);
  const w = t.hosts.error;
  if (code === 'unreachable' || code === 'notSeismic') return w[code](address);
  return Object.hasOwn(w, code) && typeof w[code as keyof typeof w] === 'string' ? (w[code as keyof typeof w] as string) : w.other(code);
}


export const GUIDE = 'https://seismic.im/docs/hosts/';
