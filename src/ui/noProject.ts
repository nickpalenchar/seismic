import type { ConfigChecked } from '../core/types';

/**
 * Whether a Seismic with no running project is a fresh one, which opens first-run setup, or one that
 * has saved projects or a configuration problem that needs recovery.
 */
export const isFirstRun = ({ projects, problems }: Pick<ConfigChecked, 'projects' | 'problems'>): boolean =>
  projects.length === 0 && !problems.some((p) => p.project !== undefined || p.code === 'invalid');
