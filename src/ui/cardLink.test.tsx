import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Item } from '../core/types';
import { PriorityMark } from './card/labels';
import { CardPill } from './cardLink';

const card = (more: Partial<Item> = {}): Item => ({ id: 'c', kind: 'task', state: 'working', title: 'Cart model', body: '', x: 0, y: 0, source: 'manual', repo: 'shop', canvasVisible: true, ...more });
const pill = (p: Parameters<typeof CardPill>[0]) => renderToStaticMarkup(createElement(CardPill, p));

test('a pill shows the state dot, the current title and the priority shape the card face shows', () => {
  const html = pill({ card: card({ labels: { priority: 'high' } }), text: 'Old title' });
  expect(html).toContain('smart-link s-working');
  expect(html).toContain('<span class="sl-dot"></span><span class="sl-title">Cart model</span>');
  expect(html).toContain(renderToStaticMarkup(createElement(PriorityMark, { priority: 'high' })));
  expect(html).not.toContain('lucide-flag');
});

test('a pill without href is no link; with one it links to the card', () => {
  expect(pill({ card: card(), text: 'Cart model' })).not.toContain('<a ');
  expect(pill({ card: card(), text: 'Cart model', href: '/shop/c' })).toContain('href="/shop/c"');
});

test('a pill of a card gone keeps the link text, muted', () => {
  for (const gone of [undefined, card({ archivedAt: '2026-11-01' })]) {
    const html = pill({ card: gone, text: 'Cart **model**' });
    expect(html).toContain('smart-link gone');
    expect(html).toContain('<span class="sl-title">Cart model</span>');
  }
});
