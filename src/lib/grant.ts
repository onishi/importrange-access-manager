/**
 * Runs IMPORTRANGE access grants for the sources the user selected, one by one.
 * A failure for one source never stops the others.
 */
import type { TokenProvider } from './auth';
import { addImportRangePermission, type GrantResponse } from './unofficial/import-range-permission';

export interface GrantTarget {
  spreadsheetId: string;
  /** From the scan: non-null means the user could not open the source, so it is not granted. */
  accessError: string | null;
}

export type GrantOutcome =
  | { spreadsheetId: string; result: 'success'; response: GrantResponse }
  | { spreadsheetId: string; result: 'failed'; reason: string; response?: GrantResponse }
  | { spreadsheetId: string; result: 'skipped'; reason: 'noSourceAccess' | 'self' };

export async function grantAll(
  getToken: TokenProvider,
  destinationId: string,
  targets: GrantTarget[],
  onProgress: (done: number, total: number, outcome: GrantOutcome) => void,
): Promise<GrantOutcome[]> {
  const outcomes: GrantOutcome[] = [];
  for (const t of targets) {
    let outcome: GrantOutcome;
    if (t.spreadsheetId === destinationId) {
      outcome = { spreadsheetId: t.spreadsheetId, result: 'skipped', reason: 'self' };
    } else if (t.accessError) {
      // Never grant access to a spreadsheet the user cannot open themselves.
      outcome = { spreadsheetId: t.spreadsheetId, result: 'skipped', reason: 'noSourceAccess' };
    } else {
      try {
        let response = await addImportRangePermission(await getToken(), destinationId, t.spreadsheetId);
        if (response.httpStatus === 401) {
          response = await addImportRangePermission(await getToken(true), destinationId, t.spreadsheetId);
        }
        outcome = response.ok
          ? { spreadsheetId: t.spreadsheetId, result: 'success', response }
          : { spreadsheetId: t.spreadsheetId, result: 'failed', reason: `HTTP ${response.httpStatus}`, response };
      } catch (e) {
        outcome = { spreadsheetId: t.spreadsheetId, result: 'failed', reason: e instanceof Error ? e.message : String(e) };
      }
    }
    outcomes.push(outcome);
    onProgress(outcomes.length, targets.length, outcome);
  }
  return outcomes;
}
