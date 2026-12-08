/**
 * Scans a spreadsheet for IMPORTRANGE sources and their access status, using only the official
 * Sheets API. Request count: 1 (metadata) + ~1 (formulas of all sheets) + ~1 (cell errors)
 * + ≤1 per named range / cell reference batch + 1 per distinct source (titles).
 */
import type { TokenProvider } from './auth';
import { parseFormula, mayContainImportRange, type SourceArg } from './formula-parser';
import {
  ApiError,
  batchGetValues,
  cellKey,
  getCellErrors,
  getSpreadsheetMeta,
  getTitle,
  quoteSheetName,
  toA1,
} from './sheets-api';
import { extractSpreadsheetId } from './spreadsheet-url';
import { classifyCell, combineVerdicts, type AccessStatus, type CellVerdict, type ErrorValue } from './status';

export interface CellLocation {
  sheetId: number;
  sheetTitle: string;
  row: number;
  col: number;
  a1: string;
}

export interface SourceEntry {
  spreadsheetId: string;
  title: string | null;
  /** Set when the title could not be read: usually the user has no access to the source. */
  accessError: string | null;
  cells: CellLocation[];
  status: AccessStatus;
  statusDetail?: string;
}

export interface UnresolvedReference {
  cell: CellLocation;
  text: string;
  reason: 'dynamic' | 'invalid' | 'emptyOrNotId' | 'readFailed';
}

export interface ScanResult {
  spreadsheetId: string;
  title: string;
  sources: SourceEntry[];
  unresolved: UnresolvedReference[];
  importRangeCellCount: number;
  /** Raw per-cell observations; shown by the PoC page to verify status detection. */
  debugCells: { cell: CellLocation; formula: string; error: ErrorValue | null; verdict: CellVerdict }[];
}

interface FoundCell {
  loc: CellLocation;
  formula: string;
  parsed: ReturnType<typeof parseFormula>;
}

/** A source argument that needs a read to resolve: key -> range to read. */
function refRange(arg: SourceArg, loc: CellLocation): string | null {
  if (arg.kind === 'cell') return `${quoteSheetName(arg.sheetName ?? loc.sheetTitle)}!${arg.a1}`;
  if (arg.kind === 'named') return arg.name;
  return null;
}

async function resolveRefs(getToken: TokenProvider, id: string, ranges: string[]): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  if (ranges.length === 0) return out;
  try {
    const res = await batchGetValues(getToken, id, ranges, 'UNFORMATTED_VALUE');
    ranges.forEach((r, i) => out.set(r, res[i]?.values?.[0]?.[0]));
  } catch (e) {
    // One bad range (e.g. a name that is not a named range) fails the whole batch: retry one by one.
    if (!(e instanceof ApiError && e.status === 400)) throw e;
    for (const r of ranges) {
      try {
        const [vr] = await batchGetValues(getToken, id, [r], 'UNFORMATTED_VALUE');
        out.set(r, vr?.values?.[0]?.[0]);
      } catch (e2) {
        if (!(e2 instanceof ApiError && e2.status === 400)) throw e2;
      }
    }
  }
  return out;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

export async function scanSpreadsheet(getToken: TokenProvider, spreadsheetId: string): Promise<ScanResult> {
  const meta = await getSpreadsheetMeta(getToken, spreadsheetId);
  const gridSheets = meta.sheets.filter((s) => s.sheetType === 'GRID');

  // 1. All formulas of all sheets, in as few requests as possible.
  const formulaRanges = await batchGetValues(
    getToken,
    spreadsheetId,
    gridSheets.map((s) => quoteSheetName(s.title)),
    'FORMULA',
  );
  const found: FoundCell[] = [];
  formulaRanges.forEach((vr, i) => {
    const sheet = gridSheets[i];
    (vr.values ?? []).forEach((row, r) =>
      row.forEach((v, c) => {
        if (!mayContainImportRange(v)) return;
        const parsed = parseFormula(v);
        if (parsed.calls.length === 0) return;
        found.push({
          loc: { sheetId: sheet.sheetId, sheetTitle: sheet.title, row: r, col: c, a1: toA1(r, c) },
          formula: v,
          parsed,
        });
      }),
    );
  });

  // 2. Resolve IMPORTRANGE(A1, ...) / IMPORTRANGE(named_range, ...).
  const toRead = new Set<string>();
  for (const f of found) for (const call of f.parsed.calls) {
    const r = refRange(call.source, f.loc);
    if (r) toRead.add(r);
  }
  const refValues = await resolveRefs(getToken, spreadsheetId, [...toRead]);

  // 3. Current results (errors) of the IMPORTRANGE cells.
  const errors = found.length ? await getCellErrors(getToken, spreadsheetId, found.map((f) => f.loc)) : new Map();

  // 4. Group by source.
  const bySource = new Map<string, { cells: CellLocation[]; verdicts: CellVerdict[] }>();
  const unresolved: UnresolvedReference[] = [];
  const debugCells: ScanResult['debugCells'] = [];
  for (const f of found) {
    const ids = new Set<string>();
    let unresolvedInCell = 0;
    for (const call of f.parsed.calls) {
      const src = call.source;
      if (src.kind === 'literal') ids.add(src.spreadsheetId);
      else if (src.kind === 'invalid' || src.kind === 'dynamic') {
        unresolved.push({ cell: f.loc, text: src.text, reason: src.kind });
        unresolvedInCell++;
      } else {
        const range = refRange(src, f.loc)!;
        if (!refValues.has(range)) {
          unresolved.push({ cell: f.loc, text: src.text, reason: 'readFailed' });
          unresolvedInCell++;
          continue;
        }
        const value = refValues.get(range);
        const id = typeof value === 'string' ? extractSpreadsheetId(value) : null;
        if (id) ids.add(id);
        else {
          unresolved.push({ cell: f.loc, text: src.text, reason: 'emptyOrNotId' });
          unresolvedInCell++;
        }
      }
    }
    const error = errors.get(cellKey(f.loc.sheetId, f.loc.row, f.loc.col)) ?? null;
    const verdict = classifyCell({
      error,
      suppressesErrors: f.parsed.suppressesErrors,
      sourceCount: ids.size + unresolvedInCell,
    });
    debugCells.push({ cell: f.loc, formula: f.formula, error, verdict });
    for (const id of ids) {
      const entry = bySource.get(id) ?? { cells: [], verdicts: [] };
      entry.cells.push(f.loc);
      entry.verdicts.push(verdict);
      bySource.set(id, entry);
    }
  }

  // 5. Titles of the sources (also checks that the user can open them).
  const ids = [...bySource.keys()];
  const titles = await mapLimit(ids, 4, async (id) => {
    try {
      return { title: await getTitle(getToken, id), accessError: null };
    } catch (e) {
      if (e instanceof ApiError) return { title: null, accessError: `${e.status} ${e.message}` };
      throw e;
    }
  });

  const sources: SourceEntry[] = ids.map((id, i) => {
    const { cells, verdicts } = bySource.get(id)!;
    const v = combineVerdicts(verdicts);
    return { spreadsheetId: id, ...titles[i], cells, status: v.status, statusDetail: v.detail };
  });

  return {
    spreadsheetId,
    title: meta.title,
    sources,
    unresolved,
    importRangeCellCount: found.length,
    debugCells,
  };
}
