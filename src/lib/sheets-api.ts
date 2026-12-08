/**
 * Google Sheets API v4 (official, documented) calls used by the extension.
 * Read-only: every request here works with the spreadsheets.readonly scope.
 */
import type { TokenProvider } from './auth';
import type { ErrorValue } from './status';

const API = 'https://sheets.googleapis.com/v4/spreadsheets';
/** Keep request URLs well under the ~16 KB limit Google front ends accept. */
const MAX_URL_LENGTH = 8000;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface SheetInfo {
  sheetId: number;
  title: string;
  /** GRID, OBJECT (chart sheet), DATA_SOURCE */
  sheetType: string;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  sheets: SheetInfo[];
}

export function columnToLetters(col: number): string {
  let s = '';
  let n = col + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function toA1(row: number, col: number): string {
  return `${columnToLetters(col)}${row + 1}`;
}

export function quoteSheetName(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function apiGet<T>(getToken: TokenProvider, url: string): Promise<T> {
  let refreshed = false;
  for (let attempt = 0; ; attempt++) {
    const token = await getToken();
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, credentials: 'omit' });
    if (res.ok) return (await res.json()) as T;
    if (res.status === 401 && !refreshed) {
      refreshed = true;
      await getToken(true);
      continue;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    let message = res.statusText;
    try {
      const body = await res.json();
      message = body?.error?.message ?? message;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, message);
  }
}

/** Splits `items` into chunks so that base + joined query params stays under MAX_URL_LENGTH. */
export function chunkParams(base: string, name: string, items: string[]): string[][] {
  const chunks: string[][] = [];
  let cur: string[] = [];
  let len = base.length;
  for (const it of items) {
    const add = name.length + 2 + encodeURIComponent(it).length;
    if (cur.length > 0 && len + add > MAX_URL_LENGTH) {
      chunks.push(cur);
      cur = [];
      len = base.length;
    }
    cur.push(it);
    len += add;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

function withParams(base: string, name: string, values: string[]): string {
  const q = values.map((v) => `${name}=${encodeURIComponent(v)}`).join('&');
  return base + (base.includes('?') ? '&' : '?') + q;
}

export async function getSpreadsheetMeta(getToken: TokenProvider, id: string): Promise<SpreadsheetMeta> {
  const fields = 'spreadsheetId,properties.title,sheets.properties(sheetId,title,sheetType)';
  const res = await apiGet<{
    spreadsheetId: string;
    properties: { title: string };
    sheets?: { properties: SheetInfo }[];
  }>(getToken, `${API}/${encodeURIComponent(id)}?fields=${encodeURIComponent(fields)}`);
  return {
    spreadsheetId: res.spreadsheetId,
    title: res.properties.title,
    sheets: (res.sheets ?? []).map((s) => ({ ...s.properties, sheetType: s.properties.sheetType ?? 'GRID' })),
  };
}

export async function getTitle(getToken: TokenProvider, id: string): Promise<string> {
  const res = await apiGet<{ properties: { title: string } }>(
    getToken,
    `${API}/${encodeURIComponent(id)}?fields=properties.title`,
  );
  return res.properties.title;
}

interface ValueRange {
  range: string;
  values?: unknown[][];
}

/**
 * values.batchGet. Returns one entry per requested range, in request order.
 * `render`: FORMULA returns formulas for formula cells (values otherwise).
 */
export async function batchGetValues(
  getToken: TokenProvider,
  id: string,
  ranges: string[],
  render: 'FORMULA' | 'UNFORMATTED_VALUE' | 'FORMATTED_VALUE',
): Promise<ValueRange[]> {
  const base = `${API}/${encodeURIComponent(id)}/values:batchGet?valueRenderOption=${render}&majorDimension=ROWS`;
  const out: ValueRange[] = [];
  for (const chunk of chunkParams(base, 'ranges', ranges)) {
    const res = await apiGet<{ valueRanges?: ValueRange[] }>(getToken, withParams(base, 'ranges', chunk));
    out.push(...(res.valueRanges ?? []));
  }
  return out;
}

/** Key for a cell: `${sheetId}:${row}:${col}` (0-based). */
export const cellKey = (sheetId: number, row: number, col: number) => `${sheetId}:${row}:${col}`;

/**
 * Reads effectiveValue.errorValue of the given cells with spreadsheets.get + includeGridData,
 * restricted by a field mask so only the needed data is transferred.
 * Returns a map cellKey -> errorValue (null = no error).
 */
export async function getCellErrors(
  getToken: TokenProvider,
  id: string,
  cells: { sheetId: number; sheetTitle: string; row: number; col: number }[],
): Promise<Map<string, ErrorValue | null>> {
  const fields = 'sheets(properties.sheetId,data(startRow,startColumn,rowData.values.effectiveValue.errorValue))';
  const base = `${API}/${encodeURIComponent(id)}?includeGridData=true&fields=${encodeURIComponent(fields)}`;
  const ranges = cells.map((c) => `${quoteSheetName(c.sheetTitle)}!${toA1(c.row, c.col)}`);
  const result = new Map<string, ErrorValue | null>();
  for (const c of cells) result.set(cellKey(c.sheetId, c.row, c.col), null);
  for (const chunk of chunkParams(base, 'ranges', ranges)) {
    const res = await apiGet<{
      sheets?: {
        properties: { sheetId: number };
        data?: {
          startRow?: number;
          startColumn?: number;
          rowData?: { values?: { effectiveValue?: { errorValue?: ErrorValue } }[] }[];
        }[];
      }[];
    }>(getToken, withParams(base, 'ranges', chunk));
    for (const sheet of res.sheets ?? []) {
      for (const d of sheet.data ?? []) {
        (d.rowData ?? []).forEach((row, r) =>
          (row.values ?? []).forEach((v, c) => {
            const err = v.effectiveValue?.errorValue;
            if (err) result.set(cellKey(sheet.properties.sheetId, (d.startRow ?? 0) + r, (d.startColumn ?? 0) + c), err);
          }),
        );
      }
    }
  }
  return result;
}
