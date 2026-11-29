import type { ConfigProblem } from '../core/types';

/**
 * Whether a Seismic with no running project is a fresh one, which opens first-run setup, or one that
 * has a configuration that did not start: a problem of one of its projects (its repository is gone,
 * its folder is no folder, it failed to start), or a configuration that cannot be read at all.
 */
export const isFirstRun = (problems: ConfigProblem[]): boolean => !problems.some((p) => p.project !== undefined || p.code === 'invalid');
