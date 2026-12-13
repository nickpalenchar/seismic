import { textOf } from './cardRefs';

/**
 * The selection as text, where it takes in card-link pills: each pill as its card's title in double
 * asterisks, as it reads in a note pasted elsewhere. Null where the selection holds no pill, so the
 * browser copies it as it would.
 */
export function selectionWithPills(sel: Selection | null): string | null {
  if (!sel?.rangeCount || sel.isCollapsed) return null;
  const holder = document.createElement('div');
  for (let k = 0; k < sel.rangeCount; k++) holder.append(sel.getRangeAt(k).cloneContents());
  const pills = holder.querySelectorAll('[data-href], .smart-link');
  if (!pills.length) return null;
  for (const p of pills) if (holder.contains(p)) p.replaceWith(`**${p.querySelector('.sl-title')?.textContent ?? p.getAttribute('data-text') ?? ''}**`);
  return textOf(holder);
}

/**
 * Copying or cutting text with card-link pills, in a field or in rendered text, puts the pills on the
 * clipboard as their cards' titles in double asterisks; a cut in a field then deletes the selection.
 */
export function copyPillsAsNames() {
  const onClipboard = (e: ClipboardEvent) => {
    const text = selectionWithPills(getSelection());
    if (text === null || !e.clipboardData) return;
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
    if (e.type === 'cut' && (document.activeElement as HTMLElement | null)?.isContentEditable) document.execCommand('delete');
  };
  document.addEventListener('copy', onClipboard);
  document.addEventListener('cut', onClipboard);
}
