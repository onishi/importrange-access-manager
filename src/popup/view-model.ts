/** Pure helpers for the popup (unit-tested). */
import type { GrantState } from '../lib/grant-state';
import type { SourceEntry } from '../lib/scan';
import type { AccessStatus } from '../lib/status';

const ORDER: Record<AccessStatus, number> = { needsAccess: 0, unknown: 1, error: 2, granted: 3 };

export function sortSources(sources: SourceEntry[]): SourceEntry[] {
  return [...sources].sort(
    (a, b) => ORDER[a.status] - ORDER[b.status] || (a.title ?? '￿').localeCompare(b.title ?? '￿'),
  );
}

/** Whether an "Allow" button makes sense: not known to work, user can open the source, not already allowed. */
export function canAllow(s: SourceEntry, grant: GrantState | undefined): boolean {
  if (s.status === 'granted' || s.accessError) return false;
  const r = grant?.results[s.spreadsheetId]?.result;
  return r !== 'success' && r !== 'pending';
}

const hasFailed = (s: SourceEntry, grant: GrantState | undefined) => grant?.results[s.spreadsheetId]?.result === 'failed';

/** Targets of "Allow All": only sources positively detected as needing access (failed ones go to "Retry failed"). */
export function allowAllTargets(sources: SourceEntry[], grant: GrantState | undefined): SourceEntry[] {
  return sources.filter((s) => s.status === 'needsAccess' && canAllow(s, grant) && !hasFailed(s, grant));
}

/** Other sources the user may add in the confirmation step (status unknown/error), unchecked by default. */
export function optionalTargets(sources: SourceEntry[], grant: GrantState | undefined): SourceEntry[] {
  return sources.filter((s) => s.status !== 'needsAccess' && canAllow(s, grant) && !hasFailed(s, grant));
}

export function failedTargets(sources: SourceEntry[], grant: GrantState | undefined): SourceEntry[] {
  return sources.filter((s) => grant?.results[s.spreadsheetId]?.result === 'failed');
}

export function countResults(grant: GrantState | undefined, ids: string[]) {
  let success = 0;
  let failed = 0;
  for (const id of ids) {
    const r = grant?.results[id]?.result;
    if (r === 'success') success++;
    else if (r === 'failed') failed++;
  }
  return { success, failed };
}
