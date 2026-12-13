






import { type ClipboardEvent, forwardRef, type KeyboardEvent, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Item } from '../core/types';
import { cardPath } from './address';
import { projectOf } from './api';
import { CardPill, SmartLink } from './cardLink';
import { type CardSearch, cardSearchAt, lines, linkText, matchingCards, referenced, textOf } from './cardRefs';
import { useHint } from './hints';
import { ListboxMenu, type ListboxState, useListbox } from './components/listbox';
import { Cards } from './message';
import { t } from './strings';
import { PromptInputHint } from './components/ai/promptInput';


export interface LinkFieldHandle {
  el: HTMLDivElement | null;
  
  type: (s: string) => void;
  
  focusEnd: () => void;
}


/**
 * A pill as the field holds it: the link it stands for in its data, kept by the caret as one piece.
 * What it shows, its `CardPill`, the field renders into it.
 */
function pill(href: string, text: string): HTMLSpanElement {
  const el = document.createElement('span');
  el.contentEditable = 'false';
  el.dataset.href = href;
  el.dataset.text = text;
  return el;
}

/** The pill right before the caret (`back`) or right after it, where the caret stands next to one. */
function pillBeside(root: HTMLElement, back: boolean): HTMLElement | null {
  const sel = getSelection();
  if (!sel?.rangeCount || !sel.isCollapsed || !sel.anchorNode || !root.contains(sel.anchorNode)) return null;
  const at = sel.anchorNode;
  let next: Node | null | undefined;
  if (at.nodeType === 3) {
    if (back ? sel.anchorOffset > 0 : sel.anchorOffset < (at.nodeValue ?? '').length) return null;
    next = back ? at.previousSibling : at.nextSibling;
  } else next = at.childNodes[back ? sel.anchorOffset - 1 : sel.anchorOffset];
  while (next?.nodeType === 3 && !next.nodeValue) next = back ? next.previousSibling : next.nextSibling;
  return next instanceof HTMLElement && next.dataset.href ? next : null;
}

/** The field's content for `md`: a block per line, its words and its pills. */
function fill(root: HTMLElement, md: string) {
  root.replaceChildren(
    ...lines(md).map((pieces) => {
      const line = document.createElement('div');
      if (!pieces.length) line.append(document.createElement('br'));
      for (const p of pieces) line.append(typeof p === 'string' ? document.createTextNode(p) : pill(p.href, p.text));
      return line;
    }),
  );
}

/** The search at the cursor, read from the text up to it, and the text node it stands in with its place there. */
function searchAt(root: HTMLElement): { search: CardSearch; node: Text; offset: number } | null {
  const sel = getSelection();
  if (!sel?.rangeCount || !sel.isCollapsed) return null;
  const at = sel.getRangeAt(0);
  if (!root.contains(at.startContainer) || at.startContainer.nodeType !== 3) return null;
  const before = document.createRange();
  before.setStart(root, 0);
  before.setEnd(at.startContainer, at.startOffset);
  const holder = document.createElement('div');
  holder.append(before.cloneContents());
  const text = textOf(holder);
  const search = cardSearchAt(text, text.length);
  
  if (!search || search.query.length + 1 > at.startOffset) return null;
  return { search, node: at.startContainer as Text, offset: at.startOffset };
}


type Place = { left: number; top: number; width: number };


const MENU_WIDTH = 460;

/** Just under the line of the search's slash, from the slash on, but not out past the field's right edge. */
function menuPlace(root: HTMLElement, node: Text, slash: number): Place | undefined {
  const frame = root.offsetParent?.getBoundingClientRect();
  const r = document.createRange();
  r.setStart(node, slash);
  r.setEnd(node, slash + 1);
  const at = r.getBoundingClientRect();
  if (!frame || !at.height) return undefined;
  const box = root.getBoundingClientRect();
  const width = Math.min(MENU_WIDTH, box.width);
  return {
    width,
    left: box.left - frame.left + Math.max(0, Math.min(at.left - box.left - 8, box.width - width)),
    
    top: Math.min(at.bottom, box.bottom) - frame.top + 4,
  };
}





export const LinkField = forwardRef<
  LinkFieldHandle,
  { self: Item; value: string; placeholder: string; className?: string; onChange: (md: string) => void; onPaste?: (e: ClipboardEvent) => void }
>(function LinkField({ self, value, placeholder, className, onChange, onPaste }, handle) {
  const { items } = useContext(Cards);
  const root = useRef<HTMLDivElement>(null);
  
  const held = useRef<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [found, setFound] = useState<{ search: CardSearch; place?: Place } | null>(null);
  const [dismissed, setDismissed] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!root.current || value === held.current) return;
    held.current = value;
    fill(root.current, value);
    gather();
  }, [value]);
  const [pills, setPills] = useState<HTMLElement[]>([]);
  /**
   * Takes the pills in the field anew after it changed (a pill typed, deleted, or back by undo):
   * each shows its `CardPill` through a portal, so it follows its card as rendered text does. A pill
   * new to the field is emptied first, as a copy may bring the markup of another.
   */
  const gather = () => {
    const now = [...(root.current?.querySelectorAll<HTMLElement>('[data-href]') ?? [])];
    if (now.length === pills.length && now.every((p, k) => p === pills[k])) return;
    for (const p of now) if (!pills.includes(p)) p.replaceChildren();
    setPills(now);
  };
  useEffect(() => {
    const mark = () => {
      const sel = getSelection();
      for (const p of root.current?.querySelectorAll<HTMLElement>('[data-href]') ?? []) p.toggleAttribute('data-picked', !!sel && !sel.isCollapsed && sel.containsNode(p));
    };
    document.addEventListener('selectionchange', mark);
    return () => document.removeEventListener('selectionchange', mark);
  }, []);
  /**
   * Backspace or Delete next to a pill selects it first, ringed, and only a second press deletes it,
   * so a pill is not lost to one key too many.
   */
  const pickFirst = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.key !== 'Backspace' && e.key !== 'Delete') || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || !root.current) return;
    const p = pillBeside(root.current, e.key === 'Backspace');
    if (!p) return;
    e.preventDefault();
    const r = document.createRange();
    r.selectNode(p);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(r);
  };
  const lookAtCursor = () => {
    const el = root.current;
    const at = el && searchAt(el);
    if (!el || !at) {
      setFound(null);
      return setDismissed(null);
    }
    setFound((f) => (f?.search.start === at.search.start && f.search.query === at.search.query ? f : { search: at.search, place: menuPlace(el, at.node, at.offset - at.search.query.length - 1) }));
  };
  const read = () => {
    const el = root.current;
    if (!el) return;
    const md = textOf(el).slice(0, 20000);
    if (md !== held.current) {
      held.current = md;
      onChange(md);
    }
    gather();
    lookAtCursor();
  };
  useImperativeHandle(handle, () => ({
    el: root.current,
    type: (s) => void document.execCommand('insertText', false, s),
    focusEnd: () => {
      const el = root.current;
      if (!el) return;
      el.focus();
      getSelection()?.selectAllChildren(el);
      getSelection()?.collapseToEnd();
    },
  }));
  const cardRefsHint = useHint('card-refs');
  const menu = focused && found && dismissed !== found.search.start ? matchingCards(items, found.search.query, self.id) : [];
  const pick = (card: Item) => {
    const el = root.current;
    const at = el && searchAt(el);
    if (!el || !at) return;
    
    const r = document.createRange();
    r.setStart(at.node, at.offset - at.search.query.length - 1);
    r.setEnd(at.node, at.offset);
    r.deleteContents();
    const space = document.createTextNode('\u00a0');
    r.insertNode(space);
    r.insertNode(pill(cardPath(projectOf(card.id), card), linkText(card.title)));
    
    const sel = getSelection()!;
    sel.removeAllRanges();
    sel.collapse(space, 1);
    cardRefsHint.markSeen();
    read();
  };
  const list = useListbox({
    count: menu.length,
    open: menu.length > 0,
    wrap: true,
    pickKeys: ['Tab'],
    resetOn: found?.search.query,
    onPick: (i) => pick(menu[i]!),
    
    onEscape: () => found && setDismissed(found.search.start),
  });
  return (
    <>
      <div
        ref={root}
        className={[className, !value && 'blank'].filter(Boolean).join(' ')}
        contentEditable
        suppressContentEditableWarning
        role={list.field.role}
        aria-multiline
        aria-placeholder={placeholder}
        data-placeholder={placeholder}
        aria-autocomplete={list.field['aria-autocomplete']}
        aria-expanded={list.field['aria-expanded']}
        aria-controls={list.field['aria-controls']}
        aria-activedescendant={list.field['aria-activedescendant']}
        data-esc={list.field['data-esc']}
        onInput={read}
        onKeyUp={(e) => {
          if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') lookAtCursor();
        }}
        onMouseUp={lookAtCursor}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onPaste={(e) => {
          onPaste?.(e);
          if (e.defaultPrevented) return;
          
          e.preventDefault();
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
        }}
        onKeyDown={(e) => {
          list.onKeyDown(e);
          if (!e.defaultPrevented) pickFirst(e);
        }}
      />
      {pills.map((p) => createPortal(<CardPill card={referenced(items, p.dataset.href!)} text={p.dataset.text!} />, p))}
      {menu.length > 0 && <CardMenu cards={menu} box={list} at={found?.place} />}
      {focused && !menu.length && cardRefsHint.shown && <PromptInputHint className="card-refs-hint">{t.cardRefs.hint}</PromptInputHint>}
    </>
  );
});

/** The cards that fit the search, the active one picked with Enter or Tab, another with the arrow keys or a click; `at`: where it stands in the field's frame. */
function CardMenu({ cards, box, at }: { cards: Item[]; box: ListboxState; at?: Place }) {
  return (
    <ListboxMenu className="card-menu absolute left-0 top-full mt-1 [&_li]:items-center! [&_li]:justify-between" style={at} box={box} items={cards} label={t.cardRefs.menu} itemKey={(c) => c.id}>
      {(c) => (
        <>
          { }
          <span className="cm-pill min-w-0 pointer-events-none">
            <SmartLink href={cardPath(projectOf(c.id), c)} text={c.title} />
          </span>
          {c.short && <span className="cm-code flex-none [font-family:var(--mono)] text-xs text-muted-foreground">{c.short}</span>}
        </>
      )}
    </ListboxMenu>
  );
}
