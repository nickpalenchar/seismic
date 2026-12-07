














import { networkInterfaces } from 'node:os';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Language } from '../core/locale';
import { MESSAGES } from '../core/messages';
import type { AccessView, DeviceView, Pairing, RemoteProblem, RemoteSetting, TailscaleState } from '../core/types';
import { LOCAL_HOSTS, hostname, type Gate } from './access';
import { BadRequest } from './board';
import type { Store } from './store';
import { OWNER_SETTINGS_FILE as SETTINGS_FILE } from '../../plugin/skills/demo/lib/language.ts';
import { Owner } from './owner';
import { remoteOf, remoteSetting, saveRemote } from './settings';
import { type ServeEntry, Tailscale } from './tailscale';

export const DEVICE_COOKIE = 'seismic-device';
/**
 * The device cookie of the Seismic a request reaches: `seismic-device-https-8443` at an address with
 * a port, `seismic-device-https` or `seismic-device-http` at one without. A cookie belongs to a host,
 * whatever its port and scheme, so two Seismics on one machine (at `:4417` and `:4418`, `tailscale
 * serve` at 443 and 8443, or `http://studio` and `https://studio`, which a browser sends without a
 * port) would each overwrite the other's under one name, and a browser or the desktop app paired with
 * both would lose the first; over plain HTTP it could not even replace one set Secure over HTTPS. The
 * scheme goes into the name beside the port too: `http://studio:8443` and `https://studio:8443` may
 * reach one Seismic, and pairing at the second would otherwise pair the first's device again and
 * replace its cookie with a Secure one the browser keeps off plain HTTP.
 */
export function deviceCookie(req: Request): string {
  const port = portOf(req);
  return `${DEVICE_COOKIE}-${schemeOf(req)}${port ? `-${port}` : ''}`;
}
/** The cookie's name before the scheme joined the port in it (`seismic-device-8443`); none at an address without a port. */
function portOnlyDeviceCookie(req: Request): string | null {
  const port = portOf(req);
  return port ? `${DEVICE_COOKIE}-${port}` : null;
}
/**
 * The device cookies named for the address a request reaches: the former base name and the names
 * of individual credentials (`seismic-device-https-8443.<tag>`). A late answer sets its cookie
 * beside newer ones and unsets only names that its request carried.
 */
function ownCookies(req: Request): string[] {
  const base = deviceCookie(req);
  return (req.headers.get('cookie')?.split(';') ?? [])
    .map((c) => c.trim())
    .filter((c) => c.indexOf('=') > 0)
    .map((c) => c.slice(0, c.indexOf('=')))
    .filter((n) => n === base || n.startsWith(`${base}.`));
}
/** The value of the cookie `name` the request carries, or none. */
function cookieOf(req: Request, name: string): string | undefined {
  const cookies = req.headers.get('cookie')?.split(';').map((c) => c.trim()) ?? [];
  return cookies.find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
}
/** The port of the address the browser used, from the host a proxy forwarded or the request's; none where it sent none. */
function portOf(req: Request): string | undefined {
  const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host') || '';
  return /:(\d+)$/.exec(host)?.[1];
}
/**
 * The scheme of the address the browser used: a proxy's `x-forwarded-proto`, else the connection's.
 * Only `http` or `https`: it goes into a cookie's name, where a stray character from a proxy would
 * make the browser drop the cookie of a pairing whose code is spent by then.
 */
function schemeOf(req: Request): 'http' | 'https' {
  const forwarded = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (forwarded === 'http' || forwarded === 'https') return forwarded;
  return new URL(req.url).protocol === 'https:' ? 'https' : 'http';
}

const OLD_DEVICE_COOKIE = 'obeya-device';

export const PAIRING_MS = 5 * 60_000;

const PAIRING_TRIES = 5;

export const LINK_MS = 60_000;

const USED_LINK_MS = 24 * 3600_000;

export const UNUSED_MS = 90 * 24 * 3600_000;

const SEEN_EVERY_MS = 60_000;

const COOKIE_MAX_AGE = 400 * 24 * 3600;

const SERVE_FILE = 'tailscale-serve.json';


export const PUBLIC = new Set(['/sw.js', '/icons/180.png', '/icons/512.png']);

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

const REDEEM_PAIRING = '/api/v1/access/pairings/redeem';
const FORWARDED = ['x-forwarded-for', 'x-forwarded-host', 'forwarded'];

const sha256 = (text: string) => new Bun.CryptoHasher('sha256').update(text).digest('hex');

/** A device's name from its browser's user agent: "iPhone · Safari". */
export function deviceName(ua: string): string {
  const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Macintosh|Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux|X11/.test(ua) ? 'Linux' : '';
  const browser = /EdgiOS|EdgA|Edg\//.test(ua) ? 'Edge' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return [device, browser].filter(Boolean).join(' · ') || ua.slice(0, 40) || '?';
}

/** This machine's addresses beyond loopback, IPv4 first: where another VPN may reach it. */
export function machineAddresses(): string[] {
  const all = Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && !a.internal && !(a.family === 'IPv6' && a.address.startsWith('fe80')));
  return [...all.filter((a) => a!.family === 'IPv4'), ...all.filter((a) => a!.family === 'IPv6')].map((a) => a!.address);
}

/** An address as it stands in a URL and a `Host` header: IPv6 in brackets. */
const inUrl = (address: string) => (address.includes(':') ? `[${address}]` : address);

export interface AccessOptions {
  store: Store;
  
  home?: string;
  tailscale?: Tailscale;
  language?: () => Language;
  now?: () => number;
  platform?: string;
  
  owner?: Owner;
}


interface Enrolled {
  token: string;
  hash: string;
  seq: number;
  device: DeviceView;
}


interface UsedLink {
  device: string;
  hash: string;
  seq: number;
  until: number;
}

interface AddressCredential {
  device: DeviceView;
  token: string;
  enrollmentOrder: number;
  seq: number;
}


export type Listen = (address: string | null) => void;






interface PairingCode {
  code: string;
  expires: number;
  tries: number;
  spent?: number;
  paired?: DeviceView;
}

export class Access implements Gate {
  
  readonly owner: Owner;
  readonly store: Store;
  private readonly home?: string;
  private readonly tailscale: Tailscale;
  private readonly language: () => Language;
  private readonly now: () => number;
  private readonly platform: string;
  private setting: RemoteSetting | null;
  private ts: TailscaleState = { state: 'missing' };
  
  private served: (ServeEntry & { name: string }) | null = null;
  
  private listening: string | null = null;
  private problem: RemoteProblem | undefined;
  private port = 0;
  private listen: Listen = () => {};
  private pairing: PairingCode | null = null;
  
  private readonly links = new Map<string, { expires: number; pairing: PairingCode; used?: UsedLink }>();
  
  private readonly from = new WeakMap<Request, string>();
  private readonly removedFns = new Set<(id: string) => void>();
  
  private applying: Promise<void> = Promise.resolve();

  constructor(o: AccessOptions) {
    this.store = o.store;
    this.home = o.home;
    this.tailscale = o.tailscale ?? new Tailscale();
    this.language = o.language ?? (() => 'en');
    this.now = o.now ?? Date.now;
    this.platform = o.platform ?? process.platform;
    this.owner = o.owner ?? new Owner({ home: o.home, language: this.language });
    this.setting = o.home ? remoteSetting(o.home) : null;
    this.served = this.readServed();
  }

  

  /** Seismic's server answers on `port`: the network is made as the setting says. */
  start(port: number, listen: Listen): Promise<void> {
    this.port = port;
    this.listen = listen;
    return this.apply(true);
  }

  /** Stops answering on the other address. */
  stop() {
    if (this.listening) this.listen(null);
    this.listening = null;
  }

  /**
   * Seismic stops: the `tailscale serve` entry goes with it, so whatever takes its port afterwards is
   * not served to the tailnet. The next start serves Seismic again, at the same address while 443 is free.
   */
  release() {
    this.stop();
    if (!this.served) return;
    
    if (this.served.target === this.target()) this.tailscale.unserveSync(this.served.name, this.served);
    this.keepServed(null);
  }

  /** Where `tailscale serve` sends this Seismic's requests. */
  private target() {
    return `http://127.0.0.1:${this.port}`;
  }

  /** Makes the network as the setting says; `check`: asks Tailscale even where it was asked before. */
  private apply(check = false): Promise<void> {
    this.applying = this.applying.then(async () => {
      try {
        await this.applyNow(check);
      } catch (e) {
        this.problem = { code: 'failed', detail: (e as Error).message };
      }
    });
    return this.applying;
  }

  private async applyNow(check: boolean) {
    const s = this.setting;
    if (s?.via !== 'address' && this.listening) {
      this.listen(null);
      this.listening = null;
    }
    if (s?.via !== 'tailscale') {
      if (this.served) {
        await this.tailscale.unserve(this.served.name, this.served, this.target()).catch(() => {});
        this.keepServed(null);
      }
      if (s?.via === 'address' && this.listening !== s.address) {
        this.problem = undefined;
        if (this.listening) this.listen(null);
        this.listening = null;
        if (!machineAddresses().includes(s.address)) {
          this.problem = { code: 'listen', detail: `${s.address} is not an address of this machine` };
          return;
        }
        try {
          this.listen(s.address);
          this.listening = s.address;
        } catch (e) {
          this.problem = { code: 'listen', detail: (e as Error).message };
        }
      }
      if (!s || s.via === 'hosts') this.problem = undefined;
      return;
    }
    if (check || this.ts.state !== 'ready') this.ts = await this.tailscale.state();
    if (this.ts.state !== 'ready') return void (this.problem = undefined);
    const name = this.ts.name;
    if (this.served && this.served.name === name && this.served.target === this.target() && !check && !this.problem) return;
    const r = await this.tailscale.serve(name, this.port, this.served?.name === name ? this.served : null);
    if ('problem' in r) {
      this.problem = r.problem;
      return;
    }
    this.problem = undefined;
    this.keepServed({ ...r.entry, name });
  }

  private readServed(): (ServeEntry & { name: string }) | null {
    if (!this.home || !existsSync(join(this.home, SERVE_FILE))) return null;
    try {
      const o = JSON.parse(readFileSync(join(this.home, SERVE_FILE), 'utf8')) as ServeEntry & { name: string };
      return typeof o.https === 'number' && typeof o.target === 'string' && typeof o.name === 'string' ? o : null;
    } catch {
      return null;
    }
  }

  private keepServed(entry: (ServeEntry & { name: string }) | null) {
    this.served = entry;
    if (!this.home) return;
    if (entry) writeFileSync(join(this.home, SERVE_FILE), `${JSON.stringify(entry, null, 2)}\n`);
    else rmSync(join(this.home, SERVE_FILE), { force: true });
  }

  /**
   * How long Seismic keeps this machine from sleeping for other devices: `off` while they may not reach
   * it, else `always` or only while a worker `works`, as the owner set it.
   */
  awake(): 'off' | 'works' | 'always' {
    return !this.setting ? 'off' : this.setting.awake === 'always' ? 'always' : 'works';
  }

  /** Where other devices reach Seismic now; `null` while they do not. */
  address(): string | null {
    const s = this.setting;
    if (s?.via === 'tailscale' && this.served && this.ts.state === 'ready' && this.served.name === this.ts.name && !this.problem)
      return `https://${this.served.name}${this.served.https === 443 ? '' : `:${this.served.https}`}`;
    if (s?.via === 'address' && this.listening === s.address) return `http://${inUrl(s.address)}:${this.port}`;
    if (s?.via === 'hosts' && s.hosts.length) return `https://${s.hosts[0]}`;
    return null;
  }

  /** The names requests may come under: this machine's, the tailnet name Seismic is served at, the hosts a reverse proxy serves it under, the other address. */
  hosts(): readonly string[] {
    return [...LOCAL_HOSTS, ...(this.served && this.setting?.via === 'tailscale' ? [this.served.name] : []), ...(this.setting?.via === 'hosts' ? this.setting.hosts : []), ...(this.listening ? [inUrl(this.listening).toLowerCase()] : [])];
  }

  /** The section "From other devices", with what Tailscale says now (and the network made anew if that changed). */
  async view(): Promise<AccessView> {
    if (this.setting?.via === 'tailscale') {
      const before = JSON.stringify(this.ts);
      this.ts = await this.tailscale.state();
      if (JSON.stringify(this.ts) !== before || (this.ts.state === 'ready' && !this.served)) await this.apply();
    } else this.ts = await this.tailscale.state();
    await this.applying;
    const p = this.livePairing();
    return {
      local: true,
      file: this.home ? join(this.home, SETTINGS_FILE) : SETTINGS_FILE,
      remote: this.setting,
      tailscale: this.ts,
      address: this.address(),
      ...(this.problem && this.setting ? { problem: this.problem } : {}),
      addresses: machineAddresses(),
      devices: this.devices(),
      pairing: p,
      platform: this.platform,
    };
  }

  /** Saves the setting (`{ remote }`), makes the network as it says, and returns the section. */
  async save(input: unknown): Promise<AccessView> {
    const given = (input as { remote?: unknown } | null)?.remote;
    if (given !== null && !remoteOf(given)) throw new BadRequest('invalid', 'remote must be null, { via: "tailscale" }, { via: "address", address } or { via: "hosts", hosts }, each with an optional awake: "always"');
    this.setting = this.home ? saveRemote(this.home, input) : remoteOf(given);
    this.problem = undefined;
    if (!this.setting) {
      this.pairing = null;
      this.links.clear();
    }
    await this.apply(true);
    return this.view();
  }

  

  /** From this machine: loopback, under one of its names, forwarded by no proxy. */
  isLocal(req: Request, server: Bun.Server<unknown>): boolean {
    const ip = server.requestIP(req)?.address;
    return !!ip && LOOPBACK.has(ip) && !FORWARDED.some((h) => req.headers.has(h)) && LOCAL_HOSTS.includes(hostname(req.headers.get('host') ?? ''));
  }

  /** Trust proxy TLS headers only on the loopback listener, never on a direct LAN connection. */
  isSecure(req: Request, server: Bun.Server<unknown>): boolean {
    const ip = server.requestIP(req)?.address;
    return this.isLocal(req, server) ||
      (!!ip && LOOPBACK.has(ip) && req.headers.has('x-forwarded-host') && req.headers.get('x-forwarded-proto') === 'https');
  }

  /**
   * What a request gets instead of its route's answer, or `null`: a local one passes with the
   * owner's key (and to sign in), a remote one from a paired device too, but for managing access;
   * another gets the page that says how to sign in or connect, or a 401 for the API.
   */
  admit(req: Request, server: Bun.Server<unknown>, route: string): Response | null {
    
    if (PUBLIC.has(route)) return null;
    
    if (this.isLocal(req, server)) return route === '/login' || route === REDEEM_PAIRING ? null : this.owner.refusal(req, server.port!, route);
    if (route === '/pair' || route === REDEEM_PAIRING) return null;
    const device = this.device(req);
    if (device) {
      this.from.set(req, device.id);
      if (route.startsWith('/api/v1/access') && !(route === '/api/v1/access' && req.method === 'GET'))
        return Response.json({ code: 'onlyHere', error: 'only on the machine Seismic runs on' }, { status: 403 });
      return null;
    }
    if (route.startsWith('/api/')) return Response.json({ code: 'notPaired', error: 'this device is not paired with Seismic' }, { status: 401 });
    return this.notPairedPage(false);
  }

  /** `/login`: a browser on this machine signs in with a one-time link; another device goes to the project, or to how to connect. */
  loginRoute(req: Request, server: Bun.Server<unknown>): Response {
    return this.isLocal(req, server) ? this.owner.login(req, server.port!) : new Response(null, { status: 303, headers: { location: '/' } });
  }

  /** The device an admitted remote request came from. */
  deviceOf(req: Request): string | undefined {
    return this.from.get(req);
  }

  /**
   * The paired device a request's cookie names; one unused for too long is removed. The cookie named
   * for this very address decides where the browser sends one: a device paired here again under it
   * and removed since is not let in by an older name's cookie beside it, the one it kept from before
   * cookies had a scheme's or port's name. Only a browser without the address's own cookie is let in
   * by an older name, from a pairing before the names changed or at another origin of this host.
   */
  device(req: Request): DeviceView | null {
    const own = ownCookies(req);
    const names = own.length ? own : [portOnlyDeviceCookie(req), DEVICE_COOKIE, OLD_DEVICE_COOKIE].filter((n): n is string => n !== null);
    return this.credential(req, names)?.device ?? null;
  }

  /**
   * Prefer the newest enrollment, then its newest credential, regardless of cookie header order.
   * Presenting an active replacement retires its predecessors on that device.
   */
  private credential(req: Request, names: string[], retired = false): AddressCredential | null {
    const now = this.now();
    const cookies = req.headers.get('cookie')?.split(';').map((c) => c.trim()) ?? [];
    let found: AddressCredential | null = null;
    for (const name of names) {
      const token = cookies.find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
      if (!token) continue;
      const hash = sha256(token);
      const known = retired ? this.store.devices.retired(hash) : this.store.devices.byToken(hash);
      if (!known || !this.stillPaired(known.device, now)) continue;
      if (!found || known.enrollmentOrder > found.enrollmentOrder || (known.enrollmentOrder === found.enrollmentOrder && known.seq > found.seq)) {
        found = { ...known, token };
      }
    }
    if (found && !retired && now - Date.parse(found.device.lastSeen) > SEEN_EVERY_MS) this.store.devices.seen(found.device.id, new Date(now).toISOString());
    return found;
  }

  /**
   * The device the browser pairs again at this address: by a credential of its own there, or by one
   * a replacement retired, where the request left before the replacement arrived. A browser whose
   * cookies there name no device pairs as a new one.
   */
  private pairedBefore(req: Request): { device: DeviceView; token: string } | undefined {
    const own = ownCookies(req);
    const current = this.credential(req, own);
    if (current && own.length === 1) return current;
    const retired = this.credential(req, own, true);
    return retired && (!current || retired.enrollmentOrder > current.enrollmentOrder) ? retired : current ?? undefined;
  }

  /** Checks inactivity before a credential can use or renew a device entry. */
  private stillPaired(device: DeviceView, now: number): boolean {
    if (now - Date.parse(device.lastSeen) <= UNUSED_MS) return true;
    this.remove(device.id);
    return false;
  }

  devices(): DeviceView[] {
    const now = this.now();
    return this.store.devices.all().filter((d) => now - Date.parse(d.lastSeen) <= UNUSED_MS);
  }

  /** Removes a device at once: its cookie lets nothing in any more, and its open pages lose their connection. */
  remove(id: string): boolean {
    const gone = this.store.devices.remove(id);
    if (gone) for (const fn of this.removedFns) fn(id);
    return gone;
  }

  onRemoved(fn: (id: string) => void) {
    this.removedFns.add(fn);
    return () => this.removedFns.delete(fn);
  }

  

  private livePairing(): Pairing | null {
    const p = this.pairing;
    const address = this.address();
    
    
    
    const until = !p || p.spent === undefined ? p?.expires : p.paired ? Math.max(p.expires, p.spent) : p.spent;
    if (!p || !address || until! <= this.now()) return null;
    return { code: p.code, url: `${address}/pair?code=${p.code}`, expires: new Date(until!).toISOString(), ...(p.spent !== undefined && !p.paired ? { linked: true as const } : {}), ...(p.paired ? { paired: p.paired } : {}) };
  }

  /** A new one-time code, valid for `PAIRING_MS`; the one before no longer pairs. */
  pair(): Pairing {
    if (!this.address()) throw new BadRequest('notReachable', 'other devices do not reach Seismic yet');
    const n = crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000;
    this.pairing = { code: String(n).padStart(6, '0'), expires: this.now() + PAIRING_MS, tries: 0 };
    return this.livePairing()!;
  }

  /**
   * A link that pairs whichever browser opens it first, at the address other devices reach Seismic
   * under, once the network is made as the setting says; `null` while they do not reach it. Not a
   * login link: that one signs in only a browser on this machine (`loginRoute`), and would carry the
   * owner's key over plain HTTP. A paired device gets a cookie of its own instead, which may not
   * manage access and goes once the device is removed.
   */
  async pairingLink(): Promise<string | null> {
    await this.applying;
    return this.address() ? this.pair().url : null;
  }

  
  /** `counts`: a wrong code spends one of the tries; one another site sent the browser here with spends none. */
  redeem(code: string, userAgent: string, counts = true, existing?: { device: DeviceView; token: string }): Enrolled | null {
    return this.check(code, counts) === 'ok' ? this.enroll(this.pairing!, userAgent, existing) : null;
  }

  /** Whether `code` is the current one; `counts`: a wrong one spends one of the tries. */
  private check(code: string, counts: boolean): 'ok' | 'wrongCode' | 'codeExpired' {
    const p = this.pairing;
    if (!p || p.spent !== undefined || p.paired || p.expires <= this.now()) return 'codeExpired';
    if (code.replace(/\D/g, '') !== p.code) {
      
      if (counts && ++p.tries >= PAIRING_TRIES) this.pairing = null;
      return 'wrongCode';
    }
    return 'ok';
  }

  /**
   * Pairs the browser with the code `p` let in, or pairs it again where it brings its credential of
   * this address (`existing`): the device stays, with a replacement credential under a cookie name
   * of its own (`ownCookies`), the old one working until the browser first presents the new one.
   */
  private enroll(p: PairingCode, userAgent: string, existing?: { device: DeviceView; token: string }): Enrolled {
    const at = new Date(this.now()).toISOString();
    const device: DeviceView = { id: existing?.device.id ?? crypto.randomUUID(), name: existing?.device.name ?? deviceName(userAgent), pairedAt: at, lastSeen: at };
    let issued: { token: string; hash: string; seq: number };
    if (existing) {
      issued = this.store.devices.renew(device, existing.token);
    } else {
      const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
      issued = { token, hash: sha256(token), seq: 0 };
      this.store.devices.add({ ...device, tokenHash: issued.hash });
    }
    p.paired = device;
    console.log(`Seismic: ${device.name} paired`);
    return { ...issued, device };
  }

  /**
   * `/pair`: the address in the QR code (`?code=`) or the form of the page for devices not paired
   * yet, or the one-time link `POST /api/v1/access/pairings/redeem` answers with (`?token=`). A device with the right
   * code or link gets its cookie and goes to the project; one already paired is paired again.
   */
  async pairRoute(req: Request, server: Bun.Server<unknown>): Promise<Response> {
    const project = () => new Response(null, { status: 303, headers: { location: '/' } });
    if (this.isLocal(req, server)) return project();
    const params = new URL(req.url).searchParams;
    const userAgent = req.headers.get('user-agent') ?? '';
    
    
    const existing = () => this.pairedBefore(req);
    if (req.method === 'GET' && params.has('token')) {
      this.pruneLinks();
      const link = this.links.get(sha256(params.get('token')!));
      
      
      if (link?.used) return this.replay(req, link.used);
      if (!link || link.expires <= this.now()) return this.notPairedPage(true);
      
      const paired = this.enroll(link.pairing, userAgent, existing());
      link.used = { device: paired.device.id, until: this.now() + USED_LINK_MS, hash: paired.hash, seq: paired.seq };
      return this.paired(req, paired);
    }
    const code = req.method === 'POST' ? String((await req.formData().catch(() => null))?.get('code') ?? '') : (params.get('code') ?? '');
    if (req.method === 'GET' && !params.has('code') && this.device(req)) return project();
    
    const paired = this.redeem(code, userAgent, req.headers.get('sec-fetch-site') !== 'cross-site', existing());
    if (!paired) return this.notPairedPage(true);
    return this.paired(req, paired);
  }

  /**
   * A used link opened again. Only the browser it paired goes on to the project: one that holds the
   * credential the link gave, or one given after it. One that still holds what the link's pairing
   * brought gets the same credential again until it is presented or retired. Recovering it takes
   * the credential it was made from and the link that issued it.
   * Any other is told it did not pair.
   */
  private replay(req: Request, used: UsedLink): Response {
    const own = ownCookies(req);
    const holder = this.credential(req, own);
    if (holder?.device.id === used.device && holder.seq >= used.seq) return new Response(null, { status: 303, headers: { location: '/' } });
    const pending = this.store.devices.pending(used.hash);
    if (pending?.sourceHash && pending.nonce && (!holder || holder.enrollmentOrder <= pending.enrollmentOrder)) {
      for (const name of own) {
        const token = cookieOf(req, name);
        if (token && sha256(token) === pending.sourceHash) {
          if (this.stillPaired(pending.device, this.now())) return this.paired(req, { token: this.store.devices.remake(token, pending.nonce), hash: used.hash });
        }
      }
    }
    return this.notPairedPage(true);
  }

  /**
   * `POST /api/v1/access/pairings/redeem` with `{ code }`: the desktop app's shell pairing with this Seismic over HTTP,
   * before it opens a window here. The right code buys a one-time link, valid for `LINK_MS`, that
   * pairs the browser which opens it (`pairRoute`); the code is spent with it. A wrong code spends
   * one of its tries, as on the page. Only for a program, not for a page of another site: the guard
   * turns away what a browser marks as cross-site, and it takes JSON alone, which a browser does not
   * send to another origin without asking first.
   */
  async pairApi(req: Request, server: Bun.Server<unknown>): Promise<Response> {
    const refuse = (status: number, code: string, error: string) => Response.json({ code, error }, { status });
    if (this.isLocal(req, server)) return refuse(409, 'onThisMachine', 'this is the Seismic of this machine: it needs no pairing');
    const mediaType = req.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    const body = mediaType === 'application/json' ? ((await req.json().catch(() => null)) as { code?: unknown } | null) : null;
    if (typeof body?.code !== 'string') return refuse(400, 'invalid', 'send { "code": "123456" } as JSON');
    
    const authority = this.authorityOf(req);
    if (!authority) return refuse(400, 'invalidHost', 'the address this request was sent to is not one a link can be made for');
    const checked = this.check(body.code, true);
    if (checked === 'wrongCode') return refuse(401, 'wrongCode', 'this code is wrong');
    if (checked === 'codeExpired') return refuse(410, 'codeExpired', 'this code has expired or was used: "Connect a device" shows a new one');
    const p = this.pairing!;
    const now = this.now();
    p.spent = now + LINK_MS;
    this.pruneLinks();
    const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
    this.links.set(sha256(token), { expires: now + LINK_MS, pairing: p });
    const url = new URL('/pair', `${schemeOf(req)}://${authority}`);
    url.searchParams.set('token', token);
    return Response.json({ url: url.href, expires: new Date(now + LINK_MS).toISOString() });
  }

  /** Forgets the links past their time: an unused one past its minute, a used one `USED_LINK_MS` after it was used. */
  private pruneLinks() {
    const now = this.now();
    for (const [hash, link] of this.links) if ((link.used?.until ?? link.expires) <= now) this.links.delete(hash);
  }

  /**
   * The address the request was sent to (a proxy's `X-Forwarded-Host`, else `Host`), where it is a
   * plain `host[:port]` with a port other than zero that a URL parser reads back as the same host,
   * one of Seismic's; else none.
   * The guard checks only the name before a colon, which `example.ts.net@evil` or one with a path
   * passes.
   */
  private authorityOf(req: Request): string | null {
    const raw = (req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host') || '').toLowerCase();
    const plain = /^(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[0-9a-f:.]+\])(?::(\d{1,5}))?$/.exec(raw);
    
    if (!plain || (plain[1] !== undefined && Number(plain[1]) === 0)) return null;
    try {
      const parsed = new URL(`${schemeOf(req)}://${raw}`);
      return parsed.hostname === hostname(raw) && this.hosts().includes(parsed.hostname) ? raw : null;
    } catch {
      return null;
    }
  }

  /**
   * The answer that gives a paired browser its cookie and leads it on to the project; the other
   * device cookies of this address it brought go, the one a pairing again replaces among them.
   */
  private paired(req: Request, paired: Pick<Enrolled, 'token' | 'hash'>): Response {
    
    const attributes = `Path=/; HttpOnly; ${schemeOf(req) === 'https' ? 'SameSite=None; Secure' : 'SameSite=Lax'}`;
    const name = `${deviceCookie(req)}.${paired.hash.slice(0, 24)}`;
    const headers = new Headers({ location: '/' });
    headers.append('set-cookie', `${name}=${paired.token}; Max-Age=${COOKIE_MAX_AGE}; ${attributes}`);
    for (const other of ownCookies(req)) if (other !== name) headers.append('set-cookie', `${other}=; Max-Age=0; ${attributes}`);
    return new Response(null, { status: 303, headers });
  }

  private notPairedPage(wrong: boolean): Response {
    const m = MESSAGES[this.language()].notPaired;
    const html = `<!doctype html>
<html lang="${this.language()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${m.title}</title>
<style>
:root { color-scheme: light dark; font: 17px/1.45 -apple-system, system-ui, sans-serif; }
body { margin: 0; padding: 12vh 24px; max-width: 30rem; margin-inline: auto; }
h1 { font-size: 1.3rem; margin: 0 0 1rem; }
form { display: flex; gap: 8px; margin-top: 1rem; }
input { flex: 1; font: inherit; font-size: 1.4rem; letter-spacing: .2em; padding: 10px 12px; border-radius: 10px; border: 1px solid #8888; min-width: 0; }
button { font: inherit; padding: 10px 18px; border-radius: 10px; border: 0; background: #2f6fde; color: #fff; }
.wrong { color: #d33; }
</style></head>
<body><h1>${m.heading}</h1>
${wrong ? `<p class="wrong">${m.wrong}</p>` : ''}<p>${m.how}</p>
<form method="post" action="/pair"><input name="code" inputmode="numeric" autocomplete="one-time-code" aria-label="${m.code}" placeholder="${m.code}" required><button>${m.pair}</button></form>
</body></html>`;
    return new Response(html, { status: 401, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  }
}
