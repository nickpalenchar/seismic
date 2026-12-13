import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Item } from '../core/types';
import { DuplicateMergePreview } from './merge';

const card = (id: string, more: Partial<Item> = {}): Item => ({
  id,
  kind: 'task',
  state: 'planned',
  title: `Card ${id}`,
  body: 'Task details.',
  x: 0,
  y: 0,
  source: 'manual',
  repo: 'shop',
  canvasVisible: true,
  ...more,
});

const renderPreview = (item: Item, partner: Item) =>
  renderToStaticMarkup(createElement(DuplicateMergePreview, { item, partner })).replace(/<!-- -->/g, '');

test('DuplicateMergePreview renders scrollable card bodies and each card status badge', () => {
  const item = card('a', { title: 'Open PRs when Codex authorizes', possibleDuplicates: ['b'] });
  const partner = card('b', { title: 'Allow resumed Codex thread to push', state: 'working' });
  const html = renderPreview(item, partner);

  expect(html.match(/merge-side-body[^"]*overflow-y-auto/g)).toHaveLength(2);
  expect(html).not.toContain('overflow-clip');
  expect(html).toContain('This card');
  expect(html).toContain('Existing card');
  expect(html).toContain('>Planned<');
  expect(html).not.toContain('Merge proposed');
  expect(html).toContain('>Working<');
  expect(html).toContain('title="Agent at work"');
  expect(html).toContain('--c:var(--working)');
  expect(html).toContain('--c:var(--planned)');
});

test('DuplicateMergePreview shows the status and tone for planned, in-review, waiting, PR, queued, and archived cards', () => {
  const cases: { item: Item; label: string; title?: string; token: string }[] = [
    { item: card('p1', { state: 'waiting', need: 'demo' }), label: 'Demo ready', token: '--waiting' },
    {
      item: card('p2', { state: 'waiting', need: 'review', review: { codeReview: { mode: 'auto', state: 'running', runs: 1, items: [] } } }),
      label: 'Reviewing',
      title: 'Agent reviewing',
      token: '--reviewing',
    },
    { item: card('p3', { state: 'waiting', need: 'review' }), label: 'Ready for review', token: '--waiting' },
    { item: card('p4', { state: 'inPr', review: { pr: { number: 42, url: 'https://example.com/42', checks: [], conflict: false } } }), label: 'In PR', token: '--inPr' },
    { item: card('p5', { state: 'approved' }), label: 'Approved', token: '--approved' },
    { item: card('p6', { state: 'planned', queue: { behind: ['x'], reason: 'r', since: '2026-12-01T00:00:00Z' } }), label: 'Queued', title: 'In the queue', token: '--planned' },
    { item: card('p7', { state: 'planned', archivedAt: '2026-12-01T00:00:00Z' }), label: 'Archived', token: '--muted-foreground' },
    { item: card('p8', { state: 'planned', possibleDuplicates: ['a'] }), label: 'Planned', token: '--planned' },
  ];

  const thisCard = card('a', { possibleDuplicates: ['p'] });
  for (const c of cases) {
    const html = renderPreview(thisCard, c.item);
    expect(html).toContain(`>${c.label}<`);
    if (c.title) expect(html).toContain(`title="${c.title}"`);
    expect(html).toContain(`--c:var(${c.token})`);
  }
});
