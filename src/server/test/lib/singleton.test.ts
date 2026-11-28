import { afterEach, expect, test } from 'bun:test';
import { provide, resetSingletons, singleton } from '../../lib/singleton';

afterEach(resetSingletons);

class Plain {}

class NeedsArguments {
  constructor(readonly path: string) {}
}

class Defaults {
  constructor(readonly plain = singleton(Plain)) {}
}

test('builds a class once and hands out the same instance', () => {
  expect(singleton(Plain)).toBe(singleton(Plain));
});

test('a class whose arguments default to singletons is built without arguments', () => {
  expect(singleton(Defaults).plain).toBe(singleton(Plain));
});

test('a class that needs arguments is refused until one is provided', () => {
  expect(() => singleton(NeedsArguments)).toThrow('NeedsArguments needs arguments');
  const given = new NeedsArguments('/db');
  provide(NeedsArguments, given);
  expect(singleton(NeedsArguments)).toBe(given);
});

test('a reset forgets every instance but leaves what was handed out as it was', () => {
  const before = singleton(Defaults);
  resetSingletons();
  expect(singleton(Defaults)).not.toBe(before);
  expect(before.plain).toBeInstanceOf(Plain);
});
