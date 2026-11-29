import { expect, test } from 'bun:test';
import { isFirstRun } from './noProject';

test('a Seismic without a configuration is a first run', () => {
  expect(isFirstRun({ projects: [], problems: [{ code: 'noProject', detail: 'Seismic needs at least one project' }] })).toBe(true);
  expect(isFirstRun({ projects: [], problems: [] })).toBe(true);
});

test('a saved project without problems still rules out first-run setup', () => {
  expect(isFirstRun({ projects: [{ repos: [{ path: '/repo' }] }], problems: [] })).toBe(false);
});

test('a configured project that did not start is not a first run, whatever the reason', () => {
  expect(isFirstRun({ projects: [], problems: [{ code: 'notRepo', project: 0, repo: 0, detail: '/gone is not a git repository' }] })).toBe(false);
  expect(isFirstRun({ projects: [], problems: [{ code: 'noFolder', project: 0, repo: 0, detail: '/gone is no folder' }] })).toBe(false);
  expect(isFirstRun({ projects: [], problems: [{ code: 'projectDown', project: 1, detail: 'failed to start' }] })).toBe(false);
});

test('a configuration that cannot be read is not a first run', () => {
  expect(isFirstRun({ projects: [], problems: [{ code: 'invalid', detail: 'bad JSON' }] })).toBe(false);
});
