/**
 * OAuth via chrome.identity. Tokens are kept only in Chrome's own token cache
 * (chrome.identity manages it); this extension never writes them to storage.
 */

/** Read formulas, cell results and spreadsheet titles. */
export const SCOPE_READ = 'https://www.googleapis.com/auth/spreadsheets.readonly';
/** Needed only for granting IMPORTRANGE access (it changes the destination spreadsheet's settings). */
export const SCOPE_WRITE = 'https://www.googleapis.com/auth/spreadsheets';

export class AuthError extends Error {}

export async function getToken(scopes: string[], interactive: boolean): Promise<string> {
  try {
    const res = await chrome.identity.getAuthToken({ interactive, scopes });
    if (!res.token) throw new AuthError('No token returned');
    return res.token;
  } catch (e) {
    throw new AuthError(e instanceof Error ? e.message : String(e));
  }
}

/** Drops a token from Chrome's cache, e.g. after a 401. */
export async function invalidateToken(token: string): Promise<void> {
  await chrome.identity.removeCachedAuthToken({ token });
}

/**
 * The Google account chrome.identity.getAuthToken acts as: the account signed in to the Chrome profile.
 * This can differ from the account selected in the Sheets tab (docs.google.com/.../u/1/...).
 */
export async function getProfileEmail(): Promise<string | null> {
  try {
    const info = await chrome.identity.getProfileUserInfo({ accountStatus: chrome.identity.AccountStatus.ANY });
    return info.email || null;
  } catch {
    return null;
  }
}

export type TokenProvider = (forceRefresh?: boolean) => Promise<string>;

/** A token provider that refreshes once after a 401. */
export function tokenProvider(scopes: string[], interactive: boolean): TokenProvider {
  let current: string | null = null;
  return async (forceRefresh = false) => {
    if (forceRefresh && current) {
      await invalidateToken(current);
      current = null;
    }
    current ??= await getToken(scopes, interactive);
    return current;
  };
}
