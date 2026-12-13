









import { Archive, ArrowLeft, Bot, Car, ChartLine, Check, ChevronDown, ChevronRight, CircleHelp, Cog, FileCheck, Inbox, ListOrdered, Map as MapIcon, Menu as MenuIcon, MessageSquareHeart, PanelLeft, Pause, Play, Plus, ScrollText, Settings, SunMoon, Table2, Users, X } from 'lucide-react';
import { type ComponentProps, createContext, type ReactNode, type Ref, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Canvas, ProjectInfo } from '../core/types';
import { projectPath, switchTo } from './address';
import { CanvasIcon, ProjectIcon } from './canvasIcon';
import { Sign, Wordmark } from './logo';
import { InboxList, type InboxProps } from './inbox';
import { closeBarMenus, leaveMenu, Menu, MenuContent, MenuItem, MenuTrigger } from './components/menu';
import { AgentsFailed, ProjectAgents, useProjectAgents } from './parts';
import { menuCombo, menuKeys, switcherKeys, t } from './strings';
import { LanguageBlock, MotionBlock, ThemeBlock } from './config';
import { Tooltip } from './components/tooltip';
import { PillButton } from './components/pill';
import { cn } from 'cn';
import { Sidebar, SidebarContent, SidebarGroup, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider } from './components/sidebar';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from './components/sheet';
import { HostIcon } from './hosts/page';
import { modalOpen } from './components/ui';
import { currentHost, hostError, hosts, openHosts, useHosts } from './hosts/shell';


const list = 'm-0 list-none p-0';

const tree = cn(list, 'mt-0.5 mb-1 pl-6');

const sectionHead = 'mx-2.5 mt-4 mb-1.5 flex items-baseline gap-1.5 text-xs font-semibold tracking-[.04em] text-muted-foreground';
const rowButton = 'flex w-full cursor-pointer items-center gap-2 rounded-sm bg-transparent px-2.5 py-1.5 text-left text-sm text-muted-foreground no-underline outline-none hover:bg-muted data-highlighted:bg-muted [&_svg]:flex-none';

const menuPanel = 'w-[min(360px,calc(100vw-28px))] rounded-lg border border-glass-edge px-3.5 pt-3.5 pb-4';


export const NAV_W = 256;
export const NAV_MIN_W = 240;
export const NAV_MAX_W = 460;

export const NAV_PROJECT_MIN = 480;
const WIDTH_KEY = 'seismic-nav-width';

const HIDDEN_KEY = 'seismic-nav-hidden';

const loadFlag = (key: string) => () => {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};
const saveFlag = (key: string) => (on: boolean) => {
  try {
    if (on) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
  } catch {}
};
export const loadNavHidden = loadFlag(HIDDEN_KEY);
export const saveNavHidden = saveFlag(HIDDEN_KEY);
export const loadNavWidth = () => {
  try {
    const value = Number(localStorage.getItem(WIDTH_KEY));
    return value >= NAV_MIN_W && value <= NAV_MAX_W ? value : NAV_W;
  } catch {
    return NAV_W;
  }
};
export const saveNavWidth = (width: number) => {
  try { localStorage.setItem(WIDTH_KEY, String(width)); } catch {}
};

interface ProjectsProps {
  project: ProjectInfo;
  projects: ProjectInfo[];
  
  onNew?: () => void;
  
  onProject?: (id: string) => void;
}

/**
 * The floating row's switcher: the project's name, and under it the projects. Where the row runs
 * short (a docked menu and a sheet beside the project), its name gives way first; where even then the
 * controls at the row's right end would run under the sheet, it steps aside at the last step, as it
 * did beside the docked menu before (⌘P, or hiding the menu, still switch projects).
 */
export function NavPill(p: ProjectsProps) {
  const [open, setOpen] = useState(false);
  const home = p.project.repos[0];
  return (
    <Menu open={open} onOpenChange={setOpen}>
      { }
      <div className="relative flex-none group-data-[fit~='3']/row:min-w-0 group-data-[fit~='3']/row:flex-[0_1_auto] group-data-[fit~='4']/row:hidden">
        <MenuTrigger asChild>
          <PillButton size="bar" on={open} className="group-data-[fit~='3']/row:max-w-full group-data-[fit~='3']/row:[&_b]:overflow-hidden group-data-[fit~='3']/row:[&_b]:text-ellipsis" title={t.nav.button}>
            <ProjectIcon icon={p.project.icon} />
            <b>{p.project.name}</b>
            <span className="text-xs text-muted-foreground group-data-[fit~='1']/row:hidden">{p.project.repos.length > 1 ? t.repos(p.project.repos.length) : home?.branch}</span>
            <ChevronDown size={12} strokeWidth={1.75} className="text-muted-foreground" aria-hidden="true" />
          </PillButton>
        </MenuTrigger>
      </div>
      <MenuContent className={menuPanel}>
        <InMenu.Provider value={ACTIVE}>
          <NavList className={list}>
            {p.projects.map((c) => (
              <ProjectRow key={c.id} project={c} here={c.id === p.project.id} repos onProject={p.onProject} />
            ))}
            {p.onNew && <NewProject onNew={p.onNew} />}
          </NavList>
        </InMenu.Provider>
        <SwitcherHint />
      </MenuContent>
    </Menu>
  );
}





const InMenu = createContext<{ active: boolean } | null>(null);
const ACTIVE = { active: true };
const INACTIVE = { active: false };

function NavList(props: ComponentProps<'ul'>) {
  return useContext(InMenu) ? <ul {...props} /> : <SidebarMenu {...props} className={cn('gap-0', props.className)} />;
}





export interface MenuActions {
  onInbox: () => void;
  
  inbox?: InboxProps;
  
  onAgents?: () => void;
  onRules?: () => void;
  onReviewRules?: () => void;
  onPerformance?: () => void;
  onFeedbackLog?: () => void;
  
  canvases: Canvas[];
  canvas?: string;
  onCanvas?: (c: Canvas) => void;
  onTable?: () => void;
  onQueue?: () => void;
  onParked?: () => void;
  onArchived?: () => void;
  
  showing?: 'archived' | 'inbox' | 'parked' | 'queue' | 'table';
  
  onConfig?: () => void;
  onHelp?: () => void;
  onFeedback?: () => void;
}

export interface MenuProps extends MenuActions {
  project: ProjectInfo;
}

/** Whether a key press keeps the menu open or closes it (`menuKeys`): ⌘\ on a Mac, Ctrl+\ elsewhere. */
export const isMenuKey = (
  e: Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>,
  platform = typeof navigator !== 'undefined' ? navigator.platform : '',
) => (menuCombo(platform)[0] === '⌘' ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey && !e.shiftKey && (e.code === 'Backslash' || e.key === '\\');

/** Focus after rendering and visibility transitions, unless newer input or focus supersedes the handoff. */
function focusAfterRender(find: () => HTMLElement | null | undefined) {
  let cancelled = false;
  let moving = false;
  let frame = 0;
  const cleanup = () => {
    removeEventListener('focusin', focused, true);
    removeEventListener('pointerdown', cancel, true);
    removeEventListener('keydown', keyed, true);
    removeEventListener('blur', cancel);
  };
  const cancel = () => { cancelled = true; cancelAnimationFrame(frame); cleanup(); };
  const focused = (e: FocusEvent) => { if (!moving && e.target !== document.body) cancel(); };
  const keyed = (e: KeyboardEvent) => { if (!e.repeat) cancel(); };
  addEventListener('focusin', focused, true);
  addEventListener('pointerdown', cancel, true);
  addEventListener('keydown', keyed, true);
  addEventListener('blur', cancel);
  frame = requestAnimationFrame(async () => {
    try {
      if (cancelled || modalOpen()) return;
      const target = find();
      if (!target) return;
      moving = true;
      target.focus({ preventScroll: true });
      moving = false;
      if (document.activeElement === target) return;
      const waitingAt = document.activeElement;
      await Promise.allSettled(target.closest('#nav')?.getAnimations().map((animation) => animation.finished) ?? []);
      if (!cancelled && !modalOpen() && target.isConnected && document.activeElement === waitingAt) {
        moving = true;
        target.focus({ preventScroll: true });
        moving = false;
      }
    } finally {
      moving = false;
      cleanup();
    }
  });
  return cancel;
}

/** Focus the menu's replacement control after it mounts and becomes visible; return its cancellation. */
export function focusMenuControl(on: boolean) {
  return focusAfterRender(() => on ? [...document.querySelectorAll<HTMLElement>('[data-nav-unlock]')].find((b) => !b.closest('[inert]')) : document.getElementById('nav-lock'));
}

/** A label with its key beside it, for a tooltip. */
const withKeys = (label: string, keys: string) => (
  <span className="flex items-center gap-2">
    {label}
    <kbd className="grid h-5 place-items-center rounded-xs border border-border px-1 font-mono text-xs text-muted-foreground">{keys}</kbd>
  </span>
);

/**
 * The menu's button, three lines, and in the browser the logo beside it; in the desktop app the
 * button floats at the start of the project's row instead, beside the project's switcher, and the
 * logo stays in the bar alone. Where the window is wide enough the menu docks on the left: pointing
 * at the button slides it in over the project for a look (`onPeek`), and a click (or ⌘\) keeps it
 * open beside the project; it then closes from its own button at its top, and the three lines leave
 * the bar. Otherwise the menu drops down under the button, and ⌘\ opens and closes that.
 * Docking closes the dropdown, so narrowing the window again leaves it closed. A dropdown that
 * docking closes hands focus to the sidebar's own control, or the trigger if still hidden; docked,
 * the trigger's own opening is held back and the button takes over a button's own activation: a
 * click focuses it, Enter acts once however long it is held, Space on its release.
 */
export function MenuButton({ docked, dockedOn, preview, onDocked, onPeek, logo = true, ...p }: MenuProps & { docked: boolean; dockedOn: boolean; preview: boolean; onDocked: (on: boolean, keyboard?: boolean) => void; onPeek: (on: boolean, at?: DOMRect) => void; logo?: boolean }) {
  const [open, setOpen] = useState(false);
  const spaceHeld = useRef(false);
  const restoreFocus = useRef<(() => void) | null>(null);
  useEffect(() => () => restoreFocus.current?.(), []);
  if (docked && open) setOpen(false);
  const live = useRef({ docked, dockedOn, onDocked, open });
  live.current = { docked, dockedOn, onDocked, open };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!isMenuKey(e) || e.defaultPrevented || modalOpen()) return;
      e.preventDefault();
      if (e.repeat) return;
      const now = live.current;
      if (now.docked) now.onDocked(!now.dockedOn, true);
      else setOpen(!now.open);
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, []);
  const lock = (keyboard = false) => onDocked(true, keyboard);
  const tip = docked ? withKeys(t.leftMenu.lock, menuKeys()) : t.leftMenu.button;
  const button = (
    <button
      id="nav-lock"
      data-on={open || undefined}
      className={cn('grid size-[34px] flex-none cursor-pointer place-items-center rounded-xs bg-transparent p-0 text-foreground hover:bg-foreground/7 data-[on]:bg-foreground/7', logo && '-ml-1.5', !logo && 'rounded-full border border-glass-edge bg-glass shadow-glass backdrop-blur-[28px] hover:bg-glass hover:shadow-lift data-[on]:bg-muted')}
      aria-label={docked ? t.leftMenu.lock : t.leftMenu.button}
      {...(docked && {
        'aria-expanded': preview || dockedOn,
        'aria-controls': 'nav',
        'aria-haspopup': undefined,
        onClick: (e: React.MouseEvent) => lock(e.detail === 0),
        onPointerEnter: (e: React.PointerEvent<HTMLButtonElement>) => { if (e.pointerType === 'mouse') onPeek(true, e.currentTarget.getBoundingClientRect()); },
        onPointerLeave: (e: React.PointerEvent<HTMLButtonElement>) => { if (e.pointerType === 'mouse') onPeek(false); },
        onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
          e.preventDefault();
          e.currentTarget.focus();
        },
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          if (e.key === ' ') spaceHeld.current = true;
          else if (e.key === 'Enter' && !e.repeat) lock(true);
        },
        onKeyUp: (e: React.KeyboardEvent) => {
          if (e.key !== ' ' || !spaceHeld.current) return;
          spaceHeld.current = false;
          lock(true);
        },
        onBlur: () => { spaceHeld.current = false; },
      })}
    >
      <MenuIcon size={18} strokeWidth={2} aria-hidden />
    </button>
  );
  return (
    <Menu open={open} onOpenChange={(o) => setOpen(o && !docked)}>
      <div className="flex items-center gap-1">
        {!(docked && dockedOn) && <Tooltip content={tip} side={logo ? 'bottom' : 'right'}><MenuTrigger asChild>{button}</MenuTrigger></Tooltip>}
        {logo && <MenuLogo />}
      </div>
      <MenuContent
        className={cn(menuPanel, 'w-[min(310px,calc(100vw-28px))] overflow-x-hidden')}
        onCloseAutoFocus={(e) => {
          const now = live.current;
          if (!now.docked) return;
          e.preventDefault();
          const active = document.activeElement;
          if (active && active !== document.body && !active.closest('[data-slot=dropdown-menu-content]')) return;
          restoreFocus.current?.();
          restoreFocus.current = focusMenuControl(now.dockedOn);
        }}
      >
        <MenuBody {...p} floating />
      </MenuContent>
    </Menu>
  );
}

/** Seismic's logo in the bar: the wordmark, the sign alone where the bar runs short (barFit.ts). */
export function MenuLogo() {
  return (
    <span className="flex h-[34px] items-center px-1 text-foreground" data-tauri-drag-region="">
      { }
      <span className="pointer-events-none block leading-0 group-data-[fit~='1']/bar:hidden">
        <Wordmark height={22} />
      </span>
      <span className="pointer-events-none hidden leading-0 group-data-[fit~='1']/bar:block">
        <Sign size={24} />
      </span>
    </span>
  );
}

/**
 * The menu docked as a sidebar on the left, sliding in and out: kept open (`on`) beside the project,
 * the full height of the window; for a look (`peek`, the pointer on the menu's button) over the
 * project, as a panel from under the button (`peekTop`) to above the status bar, which stays while
 * the pointer is on it and slides out as it leaves. Sliding out, it keeps the shape it had; it takes
 * the other shape out of view, and morphs only into the docked one, so a peek sliding in never
 * passes over its button.
 */
export function NavSheet({ on, peek, peekTop, onPeek, onDocked, width, maxWidth, onWidthChange, onWidthEnd, onResizing, ...p }: MenuProps & { on: boolean; peek: boolean; peekTop: number; onPeek: (on: boolean) => void; onDocked: (on: boolean, keyboard?: boolean) => void; width: number; maxWidth: number; onWidthChange: (width: number) => void; onWidthEnd: (width: number) => void; onResizing: (active: boolean) => void }) {
  const shown = on || peek;
  const lastShape = useRef<'docked' | 'peek'>('docked');
  const shape = on ? 'docked' : peek ? 'peek' : lastShape.current;
  lastShape.current = shape;

  const titlebar = window.seismicApp?.platform === 'macos';
  const grip = useRef<{ x: number; width: number } | null>(null);
  const nextWidth = (width: number) => Math.max(NAV_MIN_W, Math.min(width, NAV_MAX_W, maxWidth));
  const release = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = grip.current;
    if (!drag) return;
    grip.current = null;
    onResizing(false);
    const value = nextWidth(drag.width + e.clientX - drag.x);
    onWidthChange(value);
    onWidthEnd(value);
  };
  const cancel = () => {
    const drag = grip.current;
    if (!drag) return;
    grip.current = null;
    onWidthChange(drag.width);
    onResizing(false);
  };
  return (
    
    
    <SidebarProvider open={shown} onOpenChange={(o) => onDocked(o)} className="contents" style={{ '--sidebar-width': `${width}px`, '--peek-top': `${peekTop}px` } as React.CSSProperties}>
      <Sidebar
        id="nav"
        aria-hidden={!shown}
        inert={!shown}
        data-peek={shape === 'peek' || undefined}
        className={cn(
          'box-border h-auto border border-l-0 border-glass-edge bg-glass shadow-[inset_0_1px_0_var(--glass-hi),var(--lift)] backdrop-blur-[28px] backdrop-saturate-[1.6] [&>[data-sidebar=sidebar-inner]]:bg-transparent',
          on ? 'transition-[left,top,bottom,border-radius,visibility]' : 'transition-[left,visibility]',
          'duration-450 ease-[cubic-bezier(.3,.9,.3,1)]',
          shape === 'peek' ? 'z-41 top-(--peek-top) bottom-[42px] rounded-r-lg' : 'z-31 top-0 bottom-0',
          shown ? 'visible' : 'invisible [transition-delay:0s,.45s]',
        )}
        {...(peek && !on && {
          onPointerEnter: () => onPeek(true),
          onPointerLeave: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') onPeek(false); },
        })}
      >
        <SidebarContent className="overflow-clip">
          <SidebarGroup className="min-h-0 flex-1 p-0">
            <MenuBody {...p} titlebar={titlebar && shape === 'docked'} docked {...(on && { onClose: (keyboard: boolean) => onDocked(false, keyboard) })} />
          </SidebarGroup>
        </SidebarContent>
        {on && <button
          type="button"
          role="separator"
          aria-orientation="vertical"
          aria-label={t.leftMenu.resize}
          aria-valuemin={NAV_MIN_W}
          aria-valuemax={Math.min(NAV_MAX_W, maxWidth)}
          aria-valuenow={width}
          title={t.leftMenu.resizeHint}
          className="group/resize absolute inset-y-0 -right-1.5 z-40 flex w-3 cursor-ew-resize touch-none items-center justify-center bg-transparent p-0 text-muted-foreground hover:text-foreground focus-visible:text-foreground focus-visible:outline-none"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.focus();
            e.currentTarget.setPointerCapture(e.pointerId);
            grip.current = { x: e.clientX, width };
            onResizing(true);
          }}
          onPointerMove={(e) => {
            if (grip.current) onWidthChange(nextWidth(grip.current.width + e.clientX - grip.current.x));
          }}
          onPointerUp={release}
          onPointerCancel={cancel}
          onLostPointerCapture={cancel}
          onDoubleClick={() => { const value = nextWidth(NAV_W); onWidthChange(value); onWidthEnd(value); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              const value = nextWidth(width + (e.key === 'ArrowRight' ? 16 : -16));
              onWidthChange(value); onWidthEnd(value);
            }
          }}
        ><span className="block h-5 w-1 rounded-full bg-muted-foreground/70 group-hover/resize:bg-foreground group-focus-visible/resize:ring-2 group-focus-visible/resize:ring-working" aria-hidden /></button>}
      </Sidebar>
    </SidebarProvider>
  );
}

/**
 * The same menu on the phone, behind the logo at the top left: a sheet over the whole screen from
 * the left, with the entries the phone has a view for (the actions given), a tap closing it.
 */
export function PhoneNavSheet({ open, onOpenChange, ...p }: MenuProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" showCloseButton={false} className="ph-menu w-full max-w-none gap-0 overflow-x-hidden overflow-y-auto border-0 px-[max(14px,env(safe-area-inset-left))] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:max-w-none" aria-describedby={undefined}>
        <SheetDescription className="sr-only">{t.leftMenu.button}</SheetDescription>
        <div className="flex min-h-14 items-center gap-2.5">
          <Sign size={26} />
          <SheetTitle className="min-w-0 flex-1 text-xl">{t.phone.next.menuTitle}</SheetTitle>
          <SheetClose className="inline-grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-muted p-0 text-foreground" aria-label={t.phone.next.closeMenu}>
            <X size={20} strokeWidth={2.25} aria-hidden="true" />
          </SheetClose>
        </div>
        { }
        <SidebarProvider open className="contents text-lg [&_[data-sidebar=menu-button]]:min-h-11 [&_[data-sidebar=menu-button]]:text-base">
          <MenuBody {...p} phone />
        </SidebarProvider>
      </SheetContent>
    </Sheet>
  );
}

/**
 * The menu's pages: the main one, and "Configure agents", the inbox and "Appearance", each sliding in
 * over it. Back on the main page, the focus returns to the entry that opened the page. The menu is a
 * container (`menu`), so Appearance stacks its choices in a menu under 300 px (cfgCompactFieldClass).
 * Docked, each page is as tall as the menu and scrolls on its own, so nothing scrolls sideways as they
 * slide; on the main page only the list above Configure scrolls, and Configure stays at the foot.
 */
function MenuBody({ floating, titlebar, phone, docked, onClose, ...p }: MenuProps & { floating?: boolean; titlebar?: boolean; phone?: boolean; docked?: boolean; onClose?: (keyboard: boolean) => void }) {
  const [page, setPage] = useState<'main' | 'agents' | 'inbox' | 'appearance'>('main');
  const previousPage = useRef(page);
  const configureButton = useRef<HTMLButtonElement>(null);
  const inboxButton = useRef<HTMLButtonElement>(null);
  const appearanceButton = useRef<HTMLButtonElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const inboxBackButton = useRef<HTMLButtonElement>(null);
  const appearanceBackButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (previousPage.current !== page) {
      const from = previousPage.current;
      const target = page === 'agents' ? backButton : page === 'inbox' ? inboxBackButton : page === 'appearance' ? appearanceBackButton : from === 'appearance' ? appearanceButton : from === 'inbox' ? inboxButton : configureButton;
      previousPage.current = page;
      return focusAfterRender(() => target.current);
    }
  }, [page]);
  const go = (next: typeof page) => {
    if (next !== page) setPage(next);
  };
  const scroller = docked && pageScroller(!!onClose);
  const m = t.leftMenu;
  const drag = titlebar ? { 'data-tauri-drag-region': '' } : {};
  
  const run = (f: () => void) => f;
  
  const soon = !!p.onConfig;
  const agentEntries = [
    { icon: <Users size={16} strokeWidth={2} aria-hidden />, label: m.agents, onClick: p.onAgents },
    { icon: <ScrollText size={16} strokeWidth={2} aria-hidden />, label: m.rules, onClick: p.onRules },
    { icon: <FileCheck size={16} strokeWidth={2} aria-hidden />, label: m.reviewRules, onClick: p.onReviewRules },
  ].filter((e) => e.onClick || soon);
  
  const hasAgentsPage = agentEntries.length > 0 || !!p.onPerformance || !!p.onFeedbackLog;
  const canvas = p.canvases.find((c) => c.id === p.canvas) ?? p.canvases[0];
  const hasProjectEntries = !!(p.onCanvas && canvas) || !!(p.onTable ?? p.onQueue ?? p.onParked ?? p.onArchived) || (!!phone && !!p.project.agents);
  /**
   * A page beside the main one. Docked or on the phone, Escape in it goes back to the main page and
   * reaches nothing under the menu (`data-esc-back` keeps the window's own Escape off it). In the
   * dropdown, Escape closes the dropdown; `ownKeys` keeps its other keys from the dropdown's typeahead
   * and arrows, for the fields on the page.
   */
  const subPage = (name: typeof page, ownKeys?: boolean) => ({
    className: cn(pageClass(page !== name, !docked && page !== name), scroller, docked && 'self-stretch pb-8'),
    inert: page !== name,
    ...(floating
      ? ownKeys ? { onKeyDown: (e: React.KeyboardEvent) => { if (e.key !== 'Escape') e.stopPropagation(); } } : {}
      : {
          'data-esc-back': '',
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            go('main');
          },
        }),
  });
  const inbox = (
    <Entry icon={<Inbox size={16} strokeWidth={2} aria-hidden />} label={m.inbox} focusRef={inboxButton} on={p.showing === 'inbox'} keep={!!p.inbox} onClick={p.inbox ? () => go('inbox') : run(p.onInbox)} />
  );
  return (
    
    
    <div className={cn(!docked && '@container/menu', 'grid grid-cols-[100%_100%_100%_100%] items-start transition-transform duration-300 ease-[cubic-bezier(.3,.9,.3,1)]', docked && 'min-h-0 flex-1 grid-rows-[minmax(0,1fr)]', page === 'agents' && '-translate-x-full', page === 'inbox' && '-translate-x-[200%]', page === 'appearance' && '-translate-x-[300%]')}>
      <InMenu.Provider value={!floating ? null : page === 'main' ? ACTIVE : INACTIVE}>
      <div className={cn(pageClass(page !== 'main', !docked && page !== 'main'), docked && 'flex flex-col self-stretch')} inert={page !== 'main'}>
        <div className={cn(scroller, docked && 'flex-1 pb-2')}>
        {!phone && !titlebar && <HostSwitcher />}
        <div className={head(titlebar, !!onClose)} {...drag}>
          {onClose && titlebar && <CloseMenu onClose={onClose} />}
          {!titlebar && <NavList className={cn(list, 'min-w-0 flex-1')}>{inbox}</NavList>}
          {onClose && !titlebar && <CloseMenu onClose={onClose} />}
        </div>
        {!phone && titlebar && <HostSwitcher />}
        <NavList className={list}>
          {titlebar && inbox}
          {hasAgentsPage && <Entry icon={<Bot size={16} strokeWidth={2} aria-hidden />} label={m.configureAgents} focusRef={configureButton} keep onClick={() => go('agents')} end={<ChevronRight size={16} strokeWidth={2} className="ml-auto flex-none text-muted-foreground" aria-hidden />} />}
        </NavList>
        {hasProjectEntries && <h3 className={sectionHead}>
          <span className="flex-none uppercase">{m.project}</span>
          <span className="min-w-0 truncate font-medium tracking-normal text-foreground" title={p.project.name}>{p.project.name}</span>
        </h3>}
        <NavList className={list}>
          {p.onCanvas && canvas && <Entry icon={<MapIcon size={16} strokeWidth={2} aria-hidden />} label={m.canvas} on={!p.showing && p.canvases.length < 2} onClick={run(() => p.onCanvas!(canvas))} />}
          {p.onCanvas && p.canvases.length > 1 && (
            <li>
              <NavList className={tree}>
                {p.canvases.map((v) => (
                  <Entry key={v.id} icon={<CanvasIcon canvas={v} size={15} />} label={v.name} sub on={!p.showing && v.id === p.canvas} onClick={run(() => p.onCanvas!(v))} />
                ))}
              </NavList>
            </li>
          )}
          {p.onTable && <Entry icon={<Table2 size={16} strokeWidth={2} aria-hidden />} label={m.table} on={p.showing === 'table'} onClick={run(p.onTable)} />}
          {p.onQueue && <Entry icon={<ListOrdered size={16} strokeWidth={2} aria-hidden />} label={m.queue} on={p.showing === 'queue'} onClick={run(p.onQueue)} />}
          {p.onParked && <Entry icon={<Car size={16} strokeWidth={2} aria-hidden />} label={m.parked} on={p.showing === 'parked'} onClick={run(p.onParked)} />}
          {p.onArchived && <Entry icon={<Archive size={16} strokeWidth={2} aria-hidden />} label={m.archived} on={p.showing === 'archived'} onClick={run(p.onArchived)} />}
          {phone && <AgentsEntries project={p.project} />}
        </NavList>
        </div>
        <div className={footer(docked)}>
        <h3 className={cn(sectionHead, 'uppercase')}>{m.configure}</h3>
        <NavList className={list}>
          <Entry icon={<SunMoon size={16} strokeWidth={2} aria-hidden />} label={m.appearance} focusRef={appearanceButton} keep onClick={() => go('appearance')} end={<ChevronRight size={16} strokeWidth={2} className="ml-auto flex-none text-muted-foreground" aria-hidden />} />
          {p.onConfig && <Entry icon={<Settings size={16} strokeWidth={2} aria-hidden />} label={m.settings} onClick={run(p.onConfig)} />}
          {(p.onHelp || p.onFeedback) && <li role="separator" className="mx-2.5 my-1.5 h-px bg-border" />}
          {p.onHelp && <Entry icon={<CircleHelp size={16} strokeWidth={2} aria-hidden />} label={m.help} onClick={run(p.onHelp)} />}
          {p.onFeedback && <Entry icon={<MessageSquareHeart size={16} strokeWidth={2} aria-hidden />} label={t.wish.link} onClick={run(p.onFeedback)} />}
        </NavList>
        </div>
      </div>
      </InMenu.Provider>
      <InMenu.Provider value={!floating ? null : page === 'agents' ? ACTIVE : INACTIVE}>
      <div {...subPage('agents')}>
        <div className={head(titlebar, !!onClose)} {...drag}>
          {onClose && titlebar && <CloseMenu onClose={onClose} />}
          <Act sidebarItem={false} className="-ml-0.5 flex h-8 min-w-0 cursor-pointer items-center gap-2 rounded-sm bg-transparent px-2.5 text-base text-foreground hover:bg-muted" ref={backButton} keep onAct={() => go('main')} tip={m.back} aria-label={m.back}>
            <ArrowLeft size={16} strokeWidth={2} aria-hidden />
            <b>{m.configureAgents}</b>
          </Act>
          {onClose && !titlebar && <span className="ml-auto"><CloseMenu onClose={onClose} /></span>}
        </div>
        <NavList className={list}>
          {agentEntries.map((e) => <Entry key={e.label} icon={e.icon} label={e.label} soon={!e.onClick} {...(e.onClick ? { onClick: run(e.onClick) } : {})} />)}
          {p.onPerformance && <Entry icon={<ChartLine size={16} strokeWidth={2} aria-hidden />} label={m.performance} onClick={run(p.onPerformance)} />}
          {p.onFeedbackLog && (
            <li>
              <NavList className={tree}>
                <Entry label={m.feedbackLog} sub onClick={run(p.onFeedbackLog)} />
              </NavList>
            </li>
          )}
        </NavList>
      </div>
      </InMenu.Provider>
      <InMenu.Provider value={!floating ? null : page === 'inbox' ? ACTIVE : INACTIVE}>
      { }
      <div {...subPage('inbox', true)}>
        <div className={head(titlebar, !!onClose)} {...drag}>
          {onClose && titlebar && <CloseMenu onClose={onClose} />}
          <Act sidebarItem={false} className="-ml-0.5 flex h-8 min-w-0 cursor-pointer items-center gap-2 rounded-sm bg-transparent px-2.5 text-base text-foreground hover:bg-muted" ref={inboxBackButton} keep onAct={() => go('main')} tip={m.back} aria-label={m.back}>
            <ArrowLeft size={16} strokeWidth={2} aria-hidden />
            <b>{m.inbox}</b>
          </Act>
          {onClose && !titlebar && <span className="ml-auto"><CloseMenu onClose={onClose} /></span>}
        </div>
        { }
        {p.inbox && page === 'inbox' && (
          <InboxList {...p.inbox} onGo={(e) => { if (floating) leaveMenu(); p.inbox!.onGo(e); }} />
        )}
      </div>
      </InMenu.Provider>
      <InMenu.Provider value={!floating ? null : page === 'appearance' ? ACTIVE : INACTIVE}>
      { }
      <div {...subPage('appearance', true)}>
        <div className={head(titlebar, !!onClose)} {...drag}>
          {onClose && titlebar && <CloseMenu onClose={onClose} />}
          <Act sidebarItem={false} className="-ml-0.5 flex h-8 min-w-0 cursor-pointer items-center gap-2 rounded-sm bg-transparent px-2.5 text-base text-foreground hover:bg-muted" ref={appearanceBackButton} keep onAct={() => go('main')} tip={m.back} aria-label={m.back}>
            <ArrowLeft size={16} strokeWidth={2} aria-hidden />
            <b>{m.appearance}</b>
          </Act>
          {onClose && !titlebar && <span className="ml-auto"><CloseMenu onClose={onClose} /></span>}
        </div>
        <div className="px-1 pt-1">
          <LanguageBlock on={page === 'appearance'} />
          <ThemeBlock on={page === 'appearance'} />
          <MotionBlock on={page === 'appearance'} />
        </div>
      </div>
      </InMenu.Provider>
    </div>
  );
}

/**
 * The host switcher, in the desktop app alone: the host the window shows (its name, this
 * machine or remote), a click away from the others and "New host"; its cog opens that
 * host's dialog on this machine's hosts page.
 */
function HostSwitcher() {
  const all = useHosts();
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState('');
  const shown = currentHost(all);
  if (!all || !shown) return null;
  const w = t.hosts;
  const failed = (about = '') => (e: unknown) => setProblem(hostError(e, about));
  const toggle = () => (setOpen(!open), setProblem(''));
  return (
    <div className="host-switcher mt-1 mb-2 rounded-md border border-border">
      <div className="grid grid-cols-[1fr_auto] p-1">
        <Act sidebarItem={false} keep className={cn(rowButton, 'col-start-1 col-end-3 row-start-1 row-end-3 grid grid-cols-1 grid-rows-subgrid gap-0 px-2 py-0 text-foreground')} tip={w.switcher} aria-expanded={open} onAct={toggle}>
          <span className="flex items-start gap-2 pt-1.5">
            <span className="mt-0.5 flex-none"><HostIcon host={shown} size={15} /></span>
            <b className="min-w-0 flex-1 truncate">{shown.name}</b>
            <ChevronDown size={14} strokeWidth={2} className={cn('mt-1 ml-auto text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden />
          </span>
          <span className="flex items-center pl-6 text-xs text-muted-foreground">{shown.local ? w.thisMachine : w.remote}</span>
        </Act>
        <Act sidebarItem={false} className="relative col-start-2 row-start-2 mr-2 grid size-7 cursor-pointer place-items-center self-center rounded-xs bg-transparent p-0 text-muted-foreground hover:bg-muted hover:text-foreground data-highlighted:bg-muted" tip={w.settings} aria-label={w.settings} onAct={() => void openHosts(all, `?edit=${encodeURIComponent(shown.id)}`).catch(failed())}>
          <Cog size={16} strokeWidth={2} aria-hidden />
        </Act>
      </div>
      {open && (
        <NavList className={cn(list, 'border-t border-border p-1')}>
          {all.list.filter((d) => d.setUp !== false || d.id === shown.id).map((d) => (
            <Entry
              key={d.id}
              sub
              keep={d.id === shown.id}
              icon={<HostIcon host={d} size={15} />}
              label={d.name}
              on={d.id === shown.id}
              end={<span className="ml-auto flex flex-none items-center gap-1.5 text-xs text-muted-foreground">{d.local ? w.thisMachine : w.remote}{d.id === shown.id ? <Check size={14} strokeWidth={2.25} aria-hidden /> : <span className="w-3.5" />}</span>}
              onClick={() => d.id !== shown.id && void hosts.open(d.id).catch(failed(d.origin ?? ''))}
            />
          ))}
          <Entry sub icon={<Plus size={15} strokeWidth={2} aria-hidden />} label={w.newHost} onClick={() => void openHosts(all, '?new').catch(failed())} />
        </NavList>
      )}
      {problem && <p role="alert" className="m-0 px-2.5 pb-2 text-xs text-destructive [overflow-wrap:anywhere]">{problem}</p>}
    </div>
  );
}

/** The docked menu's own button at its top, which lets it go: the bar's three lines come back. */
function CloseMenu({ onClose }: { onClose: (keyboard: boolean) => void }) {
  return (
    <Tooltip content={withKeys(t.leftMenu.unlock, menuKeys())} side="bottom">
      <button
        data-nav-unlock=""
        type="button"
        className="grid size-8 flex-none cursor-pointer place-items-center rounded-xs bg-transparent p-0 text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={t.leftMenu.unlock}
        aria-expanded
        aria-controls="nav"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.repeat) e.preventDefault();
        }}
        onClick={(e) => onClose(e.detail === 0)}
      >
        <PanelLeft size={18} strokeWidth={2} aria-hidden />
      </button>
    </Tooltip>
  );
}

/** One of the menu's pages; the one out of view hides once it has slid away, and takes no height while `collapsed`. */
const pageClass = (away: boolean, collapsed = away) => cn('min-w-0', away && 'invisible [transition:visibility_0s_.3s]', collapsed && 'h-0');

/**
 * A page's head: the inbox's entry or the way back. With Close present it stays put as the list
 * scrolls; in the Mac app the traffic lights sit in it too. The sticky box
 * keeps clear of its scroller's padding, hence the negative top.
 */
const head = (titlebar?: boolean, pinned?: boolean) =>
  cn(
    'mb-0.5 flex min-h-8 items-center gap-2.5',
    pinned && 'sticky -top-3.5 z-1 -mx-3.5 -mt-3.5 h-[50px] bg-surface/88 px-3.5 backdrop-blur-[16px] reduced:bg-surface',
    titlebar && 'pl-23',
  );

/**
 * A docked page's scroller: it scrolls up and down only. It is the `menu` container there, so the
 * page's queries measure the width inside its padding, as the dropdown's grid does. When pinned,
 * it keeps the sticky head's height clear when it brings a focused entry into view.
 */
const pageScroller = (pinned?: boolean) => cn('@container/menu min-h-0 overflow-x-hidden overflow-y-auto px-3.5 pt-3.5', pinned && 'scroll-pt-[50px]');

/**
 * The Configure section's box: docked, at the foot of the menu, below the list's scroller, so it
 * takes the menu's own glass and the list never scrolls under it.
 */
const footer = (docked?: boolean) => cn(docked && 'flex-none border-t border-glass-edge px-3.5 pt-px pb-8');

/** A button of the menu: an item of the open dropdown, else a plain button. `keep` leaves the dropdown open. */
function Act({ onAct, keep, disabled, tip, sidebarItem = true, children, ...props }: { onAct?: (() => void) | undefined; keep?: boolean; disabled?: boolean; tip?: string; sidebarItem?: boolean } & Omit<ComponentProps<'button'>, 'onClick'>) {
  const menu = useContext(InMenu);
  if (!menu) {
    return (
      <Tooltip content={tip}>
        {sidebarItem ? <SidebarMenuButton asChild><button {...props} disabled={disabled} onClick={onAct}>{children}</button></SidebarMenuButton> : <button {...props} disabled={disabled} onClick={onAct}>{children}</button>}
      </Tooltip>
    );
  }
  return (
    <Tooltip content={tip}>
      <MenuItem
        asChild
        disabled={disabled || !menu.active}
        onSelect={(e) => {
          if (keep) e.preventDefault();
          else leaveMenu();
          onAct?.();
        }}
      >
        <button {...props}>{children}</button>
      </MenuItem>
    </Tooltip>
  );
}

/** One of the menu's entries: an icon, its label and what stands at its end; greyed out with "Coming soon" while it opens nothing yet. */
function Entry({ icon, label, end, on, soon, disabled, sub, keep, onClick, focusRef }: { icon?: ReactNode; label: string; end?: ReactNode; on?: boolean; soon?: boolean; disabled?: boolean; sub?: boolean; keep?: boolean; onClick?: () => void; focusRef?: Ref<HTMLButtonElement> }) {
  const menu = useContext(InMenu);
  const Item = menu ? 'li' : SidebarMenuItem;
  return (
    <Item>
      <Act
        ref={focusRef}
        className={cn(
          'box-border flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-sm bg-transparent px-2.5 py-1.5 text-left text-base text-foreground outline-none hover:not-disabled:bg-muted focus-visible:bg-muted disabled:cursor-default disabled:text-muted-foreground disabled:opacity-60 data-highlighted:bg-muted [&>svg]:flex-none [&>svg]:text-muted-foreground',
          sub && 'min-h-[30px] py-1 text-sm',
          on && 'bg-muted font-semibold',
        )}
        aria-current={on || undefined}
        disabled={soon || disabled}
        title={soon ? t.leftMenu.comingSoon : undefined}
        keep={keep}
        onAct={onClick}
      >
        {icon}
        <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">{label}</span>
        {soon ? <span className="ml-auto flex-none text-xs">{t.leftMenu.comingSoon}</span> : end}
      </Act>
    </Item>
  );
}

/**
 * On the phone, the open project's pause and resume of its agents (ProjectAgents on the desktop
 * pill's rows): the menu lists no projects there and the bar's picker only switches. Both show
 * while some agents are at work and others paused. The menu stays open, the labels turning once the
 * agents have, and a request that fails says so under them.
 */
function AgentsEntries({ project }: { project: ProjectInfo }) {
  const agents = useProjectAgents(project);
  return (
    <>
      {agents.turns.map((turn) => (
        <Entry
          key={turn}
          icon={turn === 'pause' ? <Pause size={16} strokeWidth={2} aria-hidden /> : <Play size={16} strokeWidth={2} aria-hidden />}
          label={agents.label(turn)}
          disabled={!!agents.asked}
          keep
          onClick={() => agents.run(turn)}
        />
      ))}
      {agents.failed && <li><AgentsFailed failed={agents.failed} /></li>}
    </>
  );
}

/** A project's row: a click switches there (the open one stays); its agents' pause. */
function ProjectRow({ project: c, here, repos, onGo, onProject }: { project: ProjectInfo; here: boolean; repos?: boolean; onGo?: () => void; onProject?: ((id: string) => void) | undefined }) {
  const menu = useContext(InMenu);
  const agents = useProjectAgents(c);
  const link = (
    <a
      className={cn(rowButton, here && 'bg-muted text-foreground', agents.turns.length === 1 && 'pr-12', agents.turns.length === 2 && 'pr-20')}
      href={projectPath(c.id)}
      aria-current={here ? 'page' : undefined}
      onClick={(e) => {
        onGo?.();
        
        
        if (menu && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
          leaveMenu();
          closeBarMenus();
        }
        if (onProject) {
          e.preventDefault();
          onProject(c.id);
        } else switchTo(e, projectPath(c.id));
      }}
    >
      <ProjectIcon icon={c.icon} />
      { }
      <b className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap" title={c.name}>{c.name}</b>
      {repos && <span className="min-w-0 flex-[0_1000_auto] overflow-hidden text-xs text-ellipsis whitespace-nowrap text-muted-foreground">{c.repos.map((r) => r.name).join(', ')}</span>}
    </a>
  );
  return (
    <SidebarMenuItem data-row className="group/project relative [[data-row]+&]:mt-0.5">
      <div className="relative">
        {menu ? <MenuItem asChild disabled={!menu.active} onSelect={leaveMenu}>{link}</MenuItem> : <SidebarMenuButton asChild>{link}</SidebarMenuButton>}
        <ProjectAgents project={c} item={menu} agents={agents} />
      </div>
      <AgentsFailed failed={agents.failed} />
    </SidebarMenuItem>
  );
}

/** Under a list of the projects: the key of the quick project switcher (projectSwitcher.tsx), so it is found. */
function SwitcherHint({ className }: { className?: string }) {
  return (
    <p className={cn('mt-2 mb-0 flex items-center gap-1.5 px-2.5 text-xs text-muted-foreground', className)}>
      <kbd className="grid h-5 place-items-center rounded-xs border border-border px-1 font-mono text-xs">{switcherKeys()}</kbd>
      {t.projectSwitcher.hint}
    </p>
  );
}

function NewProject({ onNew }: { onNew: () => void }) {
  const Item = useContext(InMenu) ? 'li' : SidebarMenuItem;
  return (
    <Item data-row className="[[data-row]+&]:mt-0.5">
      <Act className={cn(rowButton, 'hover:text-foreground data-highlighted:text-foreground')} onAct={onNew}>
        <Plus size={15} strokeWidth={2} aria-hidden />
        <b>{t.nav.newProject}</b>
      </Act>
    </Item>
  );
}
