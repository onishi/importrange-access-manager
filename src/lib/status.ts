/**
 * Classifies the access status of IMPORTRANGE sources from cell results.
 *
 * IMPORTANT: The Sheets API does not expose IMPORTRANGE permission state directly.
 * We infer it from each cell's effectiveValue.errorValue (see docs/technical-verification.md).
 * The message patterns below are the ones observed / documented for the "Allow access" prompt and
 * are NOT guaranteed by Google. Anything that does not match a known pattern is reported as
 * "unknown" or "error" — never guessed as granted / not granted.
 */

export type AccessStatus = 'granted' | 'needsAccess' | 'error' | 'unknown';

/** Subset of the Sheets API ErrorValue. */
export interface ErrorValue {
  type?: string;
  message?: string;
}

/**
 * Message fragments shown by Google Sheets for the "You need to connect these sheets. Allow access"
 * state. Kept in one place so that the PoC results can update them.
 */
export const NEEDS_ACCESS_PATTERNS: RegExp[] = [
  /connect these sheets/i,
  /allow access/i,
  /シートを接続/,
  /アクセスを許可/,
];

export interface CellObservation {
  /** errorValue of the cell, or null if the cell evaluated without error. */
  error: ErrorValue | null;
  /** True if the formula wraps errors (IFERROR etc.), so "no error" proves nothing. */
  suppressesErrors: boolean;
  /** Number of distinct sources referenced in this cell's formula. */
  sourceCount: number;
}

export interface CellVerdict {
  status: AccessStatus;
  detail?: string;
}

export function classifyCell(obs: CellObservation): CellVerdict {
  const e = obs.error;
  if (e) {
    const message = e.message ?? '';
    if (e.type === 'LOADING') return { status: 'unknown', detail: 'Loading' };
    if (obs.sourceCount === 1 && e.type === 'REF' && NEEDS_ACCESS_PATTERNS.some((p) => p.test(message))) {
      return { status: 'needsAccess', detail: message };
    }
    if (obs.sourceCount !== 1) return { status: 'unknown', detail: message || e.type };
    // A REF error with an unknown message may still be the permission prompt in another language.
    if (e.type === 'REF') return { status: 'unknown', detail: message || e.type };
    return { status: 'error', detail: message || e.type };
  }
  if (obs.suppressesErrors) return { status: 'unknown' };
  return { status: 'granted' };
}

/**
 * Combines the per-cell verdicts of one source. Priority:
 * needsAccess (any cell asks for access) > granted (some cell imports fine) > error > unknown.
 */
export function combineVerdicts(verdicts: CellVerdict[]): CellVerdict {
  for (const s of ['needsAccess', 'granted', 'error'] as const) {
    const v = verdicts.find((x) => x.status === s);
    if (v) return v;
  }
  return verdicts.find((v) => v.detail) ?? { status: 'unknown' };
}
