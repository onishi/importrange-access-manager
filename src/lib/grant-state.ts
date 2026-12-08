/**
 * Progress and results of grant runs, shared between the background worker (writer) and the popup (reader)
 * through chrome.storage.session (in memory only, cleared when the browser closes).
 * Only spreadsheet IDs and outcomes are stored — never tokens or spreadsheet contents.
 */
export type GrantResult = 'pending' | 'success' | 'failed' | 'skipped';

export interface GrantRecord {
  result: GrantResult;
  reason?: string;
}

export interface GrantState {
  running: boolean;
  total: number;
  done: number;
  /** Set when the run could not start (e.g. sign-in cancelled). */
  error?: string;
  results: Record<string, GrantRecord>;
}

export const grantKey = (destinationId: string) => `grant:${destinationId}`;

export type BackgroundMessage =
  | { type: 'signIn' }
  | { type: 'grant'; destinationId: string; targets: { spreadsheetId: string; accessError: string | null }[] };
