/**
 * UNOFFICIAL / UNDOCUMENTED API — isolated on purpose.
 *
 * Grants IMPORTRANGE access ("Allow access") from a source spreadsheet (donor) to a destination
 * spreadsheet, using the internal endpoint the Google Sheets web UI calls when the user clicks
 * "Allow access". Google does not document this endpoint; it may change or stop working at any
 * time. See docs/technical-verification.md for what is known and what has been verified.
 *
 * Authentication: an OAuth 2.0 access token (Authorization: Bearer) with the
 * https://www.googleapis.com/auth/spreadsheets scope, as reported by public write-ups.
 * Cookies are deliberately NOT sent (credentials: 'omit'): the token alone decides which Google
 * account acts, so the browser's other signed-in accounts cannot be used by mistake.
 */

const ENDPOINT = (destinationId: string, sourceId: string) =>
  `https://docs.google.com/spreadsheets/d/${encodeURIComponent(destinationId)}` +
  `/externaldata/addimportrangepermissions?donorDocId=${encodeURIComponent(sourceId)}`;

export interface GrantResponse {
  /** True only for an HTTP 2xx response. A 2xx does not by itself prove that formulas now load. */
  ok: boolean;
  httpStatus: number;
  /** Start of the response body, for diagnostics (PoC display). Never sent anywhere. */
  bodySnippet: string;
}

export async function addImportRangePermission(
  accessToken: string,
  destinationId: string,
  sourceId: string,
): Promise<GrantResponse> {
  const res = await fetch(ENDPOINT(destinationId, sourceId), {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'omit',
    redirect: 'manual',
    cache: 'no-store',
  });
  let bodySnippet = '';
  try {
    bodySnippet = (await res.text()).slice(0, 500);
  } catch {
    /* opaque / no body */
  }
  // redirect: 'manual' yields an opaque redirect (status 0) e.g. when sent to a login page.
  return { ok: res.ok, httpStatus: res.status, bodySnippet };
}
