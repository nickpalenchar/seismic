import { expect, test } from 'bun:test';
import { actionError, permissionRow } from './osPermissions';

test('a permission macOS has not asked for yet is missing and offers its prompt', () => {
  expect(permissionRow('microphone', 'notAsked', false)).toEqual({ mark: 'missing', action: 'grant', also: null, label: null });
  expect(permissionRow('screenRecording', 'notGranted', false)).toEqual({ mark: 'missing', action: 'grant', also: null, label: null });
});

test('once asked or refused, a permission opens its pane in System Settings, as macOS prompts only once', () => {
  expect(permissionRow('microphone', 'denied', false)).toEqual({ mark: 'missing', action: 'open', also: null, label: null });
  expect(permissionRow('accessibility', 'notGranted', true)).toEqual({ mark: 'missing', action: 'open', also: null, label: null });
  expect(permissionRow('microphone', 'granted', true)).toEqual({ mark: 'granted', action: null, also: null, label: null });
});

test('the local network is unknown until the owner tries it, since trying asks', () => {
  expect(permissionRow('localNetwork', 'unknown', false)).toEqual({ mark: 'unknown', action: 'grant', also: null, label: 'Not checked yet' });
});

test('asked before, the local network is tried again only at a click', () => {
  expect(permissionRow('localNetwork', 'unknown', true)).toEqual({ mark: 'unknown', action: 'check', also: null, label: 'Not checked yet' });
});

test('a refused local network is checked again first (its prompt may be open), its pane beside', () => {
  expect(permissionRow('localNetwork', 'notGranted', true)).toEqual({ mark: 'missing', action: 'check', also: 'open', label: null });
});

test('a granted local network can be checked again, as it may be turned off later', () => {
  expect(permissionRow('localNetwork', 'granted', true)).toEqual({ mark: 'granted', action: null, also: 'check', label: null });
});

test('App Management cannot be checked or asked for: unknown, its pane opens', () => {
  expect(permissionRow('appManagement', 'unknown', false)).toEqual({ mark: 'unknown', action: 'open', also: null, label: 'macOS does not say' });
});

test('without a state (a remote workspace, before the first check), a row is unknown and says nothing', () => {
  expect(permissionRow('microphone', undefined, false)).toEqual({ mark: 'unknown', action: 'grant', also: null, label: null });
  expect(permissionRow('appManagement', undefined, false)).toMatchObject({ mark: 'unknown', label: null });
  expect(permissionRow('localNetwork', undefined, false)).toMatchObject({ mark: 'unknown', label: null });
});

test('a failed button says on its row what to do instead', () => {
  expect(actionError('localNetwork', 'grant', 'noNetwork')).toContain('No local network');
  expect(actionError('localNetwork', 'check', 'probeFailed')).toBe('Seismic could not try the local network just now. Try again in a moment.');
  expect(actionError('microphone', 'grant', 'boom')).toContain('Privacy & Security → Microphone');
  expect(actionError('appManagement', 'open', new Error('open'))).toBe('System Settings did not open. Open it yourself: Privacy & Security → App Management.');
});
