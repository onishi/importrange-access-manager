import { expect, it } from 'vitest';
import type { GrantState } from '../src/lib/grant-state';
import type { SourceEntry } from '../src/lib/scan';
import { allowAllTargets, canAllow, countResults, failedTargets, optionalTargets, sortSources } from '../src/popup/view-model';

const src = (id: string, status: SourceEntry['status'], extra: Partial<SourceEntry> = {}): SourceEntry => ({
  spreadsheetId: id, title: id, accessError: null, cells: [], status, ...extra,
});
const sources = [
  src('granted', 'granted'),
  src('needs', 'needsAccess'),
  src('unknown', 'unknown'),
  src('noaccess', 'needsAccess', { accessError: '403' }),
  src('err', 'error'),
];
const grant: GrantState = { running: false, total: 2, done: 2, results: { unknown: { result: 'failed', reason: 'HTTP 500' }, err: { result: 'success' } } };

it('sorts needs-access first', () => {
  expect(sortSources(sources).map((s) => s.status)).toEqual(['needsAccess', 'needsAccess', 'unknown', 'error', 'granted']);
});

it('never offers to allow granted, inaccessible or already allowed sources', () => {
  expect(canAllow(sources[0], undefined)).toBe(false);
  expect(canAllow(sources[3], undefined)).toBe(false);
  expect(canAllow(sources[4], grant)).toBe(false);
  expect(canAllow(sources[1], { running: true, total: 1, done: 0, results: { needs: { result: 'pending' } } })).toBe(false);
});

it('Allow All targets only detected needs-access; unknown/error are optional', () => {
  expect(allowAllTargets(sources, grant).map((s) => s.spreadsheetId)).toEqual(['needs']);
  const failedNeeds: GrantState = { ...grant, results: { needs: { result: 'failed' } } };
  expect(allowAllTargets(sources, failedNeeds)).toEqual([]);
  expect(optionalTargets(sources, grant)).toEqual([]);
  expect(optionalTargets(sources, undefined).map((s) => s.spreadsheetId)).toEqual(['unknown', 'err']);
});

it('failed targets and counts', () => {
  expect(failedTargets(sources, grant).map((s) => s.spreadsheetId)).toEqual(['unknown']);
  expect(countResults(grant, sources.map((s) => s.spreadsheetId))).toEqual({ success: 1, failed: 1 });
});
