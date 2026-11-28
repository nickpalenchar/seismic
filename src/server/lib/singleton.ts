type Class<T> = abstract new (...args: never[]) => T;

const instances = new Map<Class<unknown>, unknown>();

/**
 * The one instance of `Class`: built with no arguments the first time it is asked for, the same one
 * afterwards. A class that needs arguments (and no defaults that resolve through `singleton` in turn)
 * must be put in with `provide` first; asking for it before that is refused with its name.
 */
export function singleton<T>(Class: Class<T>): T {
  if (!instances.has(Class)) {
    if (Class.length > 0) throw new Error(`${Class.name} needs arguments: put an instance in with provide(${Class.name}, …) before it is asked for`);
    instances.set(Class, new (Class as unknown as new () => T)());
  }
  return instances.get(Class) as T;
}

/** Puts a ready-made instance in for `Class`: what cannot be built from nothing (the store, the access gate, the configuration). */
export function provide<T>(Class: Class<T>, instance: T): void {
  instances.set(Class, instance);
}

/**
 * Forgets every instance, so the server that starts next, or the next test, builds its own. What
 * was handed out before keeps what it was given: a class takes its singletons in its constructor
 * and holds them, so a server already running is not changed by a later reset.
 */
export function resetSingletons(): void {
  instances.clear();
}
