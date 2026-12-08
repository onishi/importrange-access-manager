/**
 * Background service worker. Runs the steps that must survive the popup closing:
 * interactive Google sign-in (the consent window takes focus and closes the popup) and grant runs.
 */
import { AuthError, getToken, SCOPE_READ, SCOPE_WRITE, tokenProvider } from './lib/auth';
import { grantAll, type GrantOutcome } from './lib/grant';
import { grantKey, type BackgroundMessage, type GrantState } from './lib/grant-state';

const running = new Set<string>();

async function setState(destinationId: string, state: GrantState) {
  await chrome.storage.session.set({ [grantKey(destinationId)]: state });
}

async function runGrant(destinationId: string, targets: { spreadsheetId: string; accessError: string | null }[]) {
  if (running.has(destinationId) || targets.length === 0) return;
  running.add(destinationId);
  const key = grantKey(destinationId);
  const prev = ((await chrome.storage.session.get(key))[key] as GrantState | undefined)?.results ?? {};
  const state: GrantState = { running: true, total: targets.length, done: 0, results: { ...prev } };
  for (const t of targets) state.results[t.spreadsheetId] = { result: 'pending' };
  try {
    await setState(destinationId, state);
    // The write scope is requested only now, when the user has confirmed a grant.
    const provider = tokenProvider([SCOPE_WRITE], true);
    await provider();
    await grantAll(provider, destinationId, targets, async (done, _total, o: GrantOutcome) => {
      state.done = done;
      state.results[o.spreadsheetId] = o.result === 'success' ? { result: 'success' } : { result: o.result, reason: o.reason };
      await setState(destinationId, state);
    });
  } catch (e) {
    state.error = e instanceof AuthError ? `auth: ${e.message}` : e instanceof Error ? e.message : String(e);
    for (const t of targets) {
      if (state.results[t.spreadsheetId]?.result === 'pending') state.results[t.spreadsheetId] = { result: 'failed', reason: state.error };
    }
  } finally {
    state.running = false;
    await setState(destinationId, state);
    running.delete(destinationId);
  }
}

chrome.runtime.onMessage.addListener((msg: BackgroundMessage, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return;
  if (msg.type === 'signIn') {
    getToken([SCOPE_READ], true).then(
      () => sendResponse({ ok: true }),
      (e: Error) => sendResponse({ ok: false, error: e.message }),
    );
    return true;
  }
  if (msg.type === 'grant') {
    void runGrant(msg.destinationId, msg.targets);
    sendResponse({ ok: true });
  }
});
