/** Detecting Google Sheets URLs and extracting spreadsheet IDs. Pure functions, no Chrome APIs. */

export interface SpreadsheetPage {
  spreadsheetId: string;
  /** The N in docs.google.com/spreadsheets/u/N/... if present (multi-account hint), else null. */
  authUserIndex: number | null;
  /** The gid of the open tab, if present in the URL. */
  gid: string | null;
}

const ID_IN_URL = /\/spreadsheets\/(?:u\/(\d+)\/)?d\/([a-zA-Z0-9_-]+)/;

/** Parses the URL of a browser tab. Returns null if it is not a Google Sheets document. */
export function parseSpreadsheetPage(url: string | undefined | null): SpreadsheetPage | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com') return null;
  const m = ID_IN_URL.exec(u.pathname);
  if (!m) return null;
  const gidMatch = /(?:^|[#&?])gid=(\d+)/.exec(u.hash + '&' + u.search);
  const authuser = u.searchParams.get('authuser');
  let authUserIndex: number | null = m[1] !== undefined ? Number(m[1]) : null;
  if (authUserIndex === null && authuser !== null && /^\d+$/.test(authuser)) authUserIndex = Number(authuser);
  return { spreadsheetId: m[2], authUserIndex, gid: gidMatch ? gidMatch[1] : null };
}

/**
 * Extracts a spreadsheet ID from the first argument of IMPORTRANGE as Google Sheets accepts it:
 * either a full spreadsheet URL or a bare key.
 */
export function extractSpreadsheetId(value: string): string | null {
  const v = value.trim();
  if (v === '') return null;
  const inUrl = /\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/.exec(v);
  if (inUrl) return inUrl[1];
  if (/^https?:\/\//i.test(v)) {
    // Legacy-style ?key= URLs.
    const key = /[?&]key=([a-zA-Z0-9_-]+)/.exec(v);
    return key ? key[1] : null;
  }
  // Bare ID. Modern IDs are 44 chars; accept a conservative range to avoid treating words as IDs.
  if (/^[a-zA-Z0-9_-]{25,100}$/.test(v)) return v;
  return null;
}

export function spreadsheetUrl(id: string, authUserIndex: number | null = null): string {
  const u = authUserIndex !== null ? `u/${authUserIndex}/` : '';
  return `https://docs.google.com/spreadsheets/${u}d/${encodeURIComponent(id)}/edit`;
}

/** Link to a specific cell, so the user can open it and use the built-in "Allow access" button. */
export function cellUrl(id: string, sheetId: number, a1: string, authUserIndex: number | null = null): string {
  return `${spreadsheetUrl(id, authUserIndex)}#gid=${sheetId}&range=${encodeURIComponent(a1)}`;
}
