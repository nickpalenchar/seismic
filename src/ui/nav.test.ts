import { expect, test } from 'bun:test';
import { isMenuKey } from './nav';
import { menuKeys } from './strings';

const press = (more: Partial<KeyboardEvent>) => ({ key: '\\', code: 'Backslash', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...more });

test('⌘\\ keeps the menu open or closes it on a Mac, Ctrl+\\ elsewhere', () => {
  expect(isMenuKey(press({ metaKey: true }), 'MacIntel')).toBe(true);
  expect(isMenuKey(press({ ctrlKey: true }), 'MacIntel')).toBe(false);
  expect(isMenuKey(press({ ctrlKey: true }), 'Win32')).toBe(true);
  expect(isMenuKey(press({ metaKey: true }), 'Linux x86_64')).toBe(false);
  expect(menuKeys('MacIntel')).toBe('⌘\\');
  expect(menuKeys('Win32')).toBe('Ctrl+\\');
});

test('the backslash key counts where the layout gives it another character, and not with Shift or Alt', () => {
  expect(isMenuKey(press({ metaKey: true, key: '#' }), 'MacIntel')).toBe(true);
  expect(isMenuKey(press({ metaKey: true, shiftKey: true }), 'MacIntel')).toBe(false);
  expect(isMenuKey(press({ metaKey: true, altKey: true }), 'MacIntel')).toBe(false);
  expect(isMenuKey(press({ metaKey: true, key: 'p', code: 'KeyP' }), 'MacIntel')).toBe(false);
});
