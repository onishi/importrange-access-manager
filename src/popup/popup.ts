import { AuthError, getProfileEmail, SCOPE_READ, tokenProvider } from '../lib/auth';
import { grantKey, type BackgroundMessage, type GrantState } from '../lib/grant-state';
import { t, tn } from '../lib/i18n';
import { scanSpreadsheet, type ScanResult, type SourceEntry } from '../lib/scan';
import { ApiError } from '../lib/sheets-api';
import { cellUrl, parseSpreadsheetPage, spreadsheetUrl, type SpreadsheetPage } from '../lib/spreadsheet-url';
import type { AccessStatus } from '../lib/status';
import { allowAllTargets, canAllow, countResults, failedTargets, optionalTargets, sortSources } from './view-model';

type Phase = 'loading' | 'notSheet' | 'needSignIn' | 'scanning' | 'ready' | 'error';

interface ConfirmItem {
  source: SourceEntry;
  checked: boolean;
}

const state = {
  phase: 'loading' as Phase,
  page: null as SpreadsheetPage | null,
  tabId: undefined as number | undefined,
  tabUrl: '',
  email: null as string | null,
  error: '',
  scan: null as ScanResult | null,
  grant: undefined as GrantState | undefined,
  confirm: null as ConfirmItem[] | null,
  reloaded: false,
};

// ---------- tiny DOM helper ----------
type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, unknown>> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k in el && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

const STATUS_ICON: Record<AccessStatus, string> = { granted: '✓', needsAccess: '!', error: '✕', unknown: '?' };
const STATUS_LABEL: Record<AccessStatus, string> = {
  granted: 'statusGranted',
  needsAccess: 'statusNeedsAccess',
  error: 'statusError',
  unknown: 'statusUnknown',
};

function spinner(text: string) {
  return h('p', { class: 'muted' }, h('span', { class: 'spinner' }), text);
}

function grantResultText(id: string): { text: string; cls: string } | null {
  const r = state.grant?.results[id];
  if (!r) return null;
  switch (r.result) {
    case 'pending':
      return { text: t('resultPending'), cls: '' };
    case 'success':
      return { text: t('resultSuccess'), cls: 'ok' };
    case 'failed':
      return { text: t('resultFailed', r.reason ?? ''), cls: 'ng' };
    case 'skipped':
      return { text: t(`resultSkipped_${r.reason}`), cls: 'ng' };
  }
}

// ---------- views ----------
function sourceRow(s: SourceEntry) {
  const page = state.page!;
  const result = grantResultText(s.spreadsheetId);
  const meta = h(
    'div',
    { class: 'meta', title: [s.spreadsheetId, s.statusDetail].filter(Boolean).join('\n') },
    `${tn('cells', s.cells.length)} · ${s.accessError ? t('noSourceAccess') : t(STATUS_LABEL[s.status])}`,
    result && ' · ',
    result && h('span', { class: result.cls }, result.text),
  );
  const allow = canAllow(s, state.grant)
    ? h('button', { class: 'small', disabled: !!state.grant?.running, onclick: () => openConfirm([s], []) }, t('allow'))
    : null;
  return h(
    'li',
    { class: 'row' },
    h('span', { class: `icon ${s.status}`, title: t(STATUS_LABEL[s.status]) }, STATUS_ICON[s.status]),
    h(
      'div',
      { class: 'name' },
      h(
        'a',
        { href: spreadsheetUrl(s.spreadsheetId, page.authUserIndex), target: '_blank', title: t('openTitle') },
        s.title ?? t('untitled'),
      ),
      meta,
    ),
    h('div', { class: 'side' }, allow),
  );
}

function readyView(result: ScanResult): Node[] {
  const page = state.page!;
  const nodes: Node[] = [];
  const sources = sortSources(result.sources);
  const grant = state.grant;

  if (sources.length === 0) {
    nodes.push(h('p', {}, t('noImportRange')));
  } else {
    const needs = sources.filter((s) => s.status === 'needsAccess').length;
    nodes.push(h('div', { class: 'summary' }, tn('summary', sources.length, needs)));
    nodes.push(h('ul', { class: 'list' }, ...sources.map(sourceRow)));
  }

  // Progress / results of the grant run.
  const ids = sources.map((s) => s.spreadsheetId);
  if (grant?.running) {
    const pct = grant.total ? Math.round((grant.done / grant.total) * 100) : 0;
    nodes.push(
      h('p', { class: 'muted small' }, t('granting', grant.done, grant.total)),
      h('div', { class: 'progress' }, h('div', { style: `width:${pct}%` })),
    );
  } else if (grant) {
    const { success, failed } = countResults(grant, ids);
    if (grant.error) nodes.push(h('div', { class: 'note' }, t('errorGeneric', grant.error)));
    if (success + failed > 0) {
      nodes.push(
        h(
          'div',
          { class: 'note info' },
          t('doneSummary', success, failed),
          state.reloaded ? h('div', { class: 'small muted' }, t('reloadedHint')) : null,
        ),
      );
    }
  }

  if (result.unresolved.length) {
    nodes.push(
      h(
        'details',
        {},
        h('summary', {}, tn('unresolvedTitle', result.unresolved.length)),
        h('div', { class: 'small muted' }, t('unresolvedHelp')),
        h(
          'ul',
          { class: 'small' },
          ...result.unresolved.map((u) =>
            h(
              'li',
              {},
              h(
                'a',
                { href: cellUrl(result.spreadsheetId, u.cell.sheetId, u.cell.a1, page.authUserIndex), target: '_blank' },
                `${u.cell.sheetTitle}!${u.cell.a1}`,
              ),
              ` ${u.text} (${t(`reason_${u.reason}`)})`,
            ),
          ),
        ),
      ),
    );
  }

  const all = allowAllTargets(sources, grant);
  const optional = optionalTargets(sources, grant);
  const failed = failedTargets(sources, grant);
  const busy = !!grant?.running;
  const anySuccess = countResults(grant, ids).success > 0;
  nodes.push(
    h(
      'div',
      { class: 'actions' },
      all.length > 0
        ? h('button', { class: 'primary', disabled: busy, onclick: () => openConfirm(all, optional) }, t('allowAll', all.length))
        : null,
      failed.length > 0 && !busy
        ? h('button', { onclick: () => openConfirm(failed, []) }, t('retryFailed', failed.length))
        : null,
      anySuccess && !busy ? h('button', { onclick: reloadTab }, t('reloadSheet')) : null,
      h('button', { disabled: busy, onclick: () => void scan() }, t('refresh')),
    ),
  );
  return nodes;
}

function confirmView(items: ConfirmItem[]): Node[] {
  const count = items.filter((i) => i.checked).length;
  return [
    h('p', { class: 'summary' }, t('confirmTitle')),
    h('div', { class: 'note' }, t('confirmWarning', state.scan?.title ?? '')),
    h(
      'ul',
      { class: 'confirm-list' },
      ...items.map((it) =>
        h(
          'li',
          {},
          h(
            'label',
            {},
            h('input', {
              type: 'checkbox',
              checked: it.checked,
              onchange: (e: Event) => {
                it.checked = (e.target as HTMLInputElement).checked;
                render();
              },
            }),
            h('span', {}, it.source.title ?? it.source.spreadsheetId),
            it.source.status !== 'needsAccess'
              ? h('span', { class: 'meta' }, `${t(STATUS_LABEL[it.source.status])} (${t('confirmUnknownNote')})`)
              : null,
          ),
        ),
      ),
    ),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'primary', disabled: count === 0, onclick: startGrant }, t('confirmOk', count)),
      h('button', { onclick: () => ((state.confirm = null), render()) }, t('cancel')),
    ),
  ];
}

function render() {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  document.getElementById('app-title')!.textContent = t('extName');
  document.getElementById('doc-title')!.textContent = state.scan?.title ?? '';
  document.getElementById('account')!.textContent =
    state.phase === 'notSheet' ? '' : t('account', state.email ?? t('accountUnknown'));

  const main = document.getElementById('main')!;
  const nodes: Node[] = [];
  const page = state.page;
  if (page && page.authUserIndex !== null && page.authUserIndex > 0 && state.phase !== 'notSheet') {
    nodes.push(h('div', { class: 'note' }, t('accountWarning', page.authUserIndex)));
  }
  switch (state.phase) {
    case 'loading':
      nodes.push(spinner(''));
      break;
    case 'notSheet':
      nodes.push(h('p', {}, t('notSheet')));
      break;
    case 'needSignIn':
      nodes.push(
        h('p', {}, t('signInPrompt')),
        h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: signIn }, t('signIn'))),
        h('p', { class: 'muted small' }, t('signInReopen')),
      );
      break;
    case 'scanning':
      nodes.push(spinner(t('scanning')));
      break;
    case 'error':
      nodes.push(
        h('div', { class: 'note' }, state.error),
        h('div', { class: 'actions' }, h('button', { onclick: () => void scan() }, t('refresh'))),
      );
      break;
    case 'ready':
      nodes.push(...(state.confirm ? confirmView(state.confirm) : readyView(state.scan!)));
      break;
  }
  if (state.phase !== 'notSheet' && state.phase !== 'loading') {
    nodes.push(
      h(
        'div',
        { class: 'footer small muted' },
        h('span', {}, t('unofficialNote')),
        h('a', { href: '#', onclick: openDiagnostics }, t('diagnostics')),
      ),
    );
  }
  main.replaceChildren(...nodes);
}

// ---------- actions ----------
async function scan() {
  if (!state.page) return;
  state.phase = 'scanning';
  state.confirm = null;
  render();
  try {
    state.scan = await scanSpreadsheet(tokenProvider([SCOPE_READ], false), state.page.spreadsheetId);
    state.phase = 'ready';
  } catch (e) {
    if (e instanceof AuthError) {
      state.phase = 'needSignIn';
    } else if (e instanceof ApiError && (e.status === 403 || e.status === 404)) {
      state.phase = 'error';
      state.error = t('errorNoDestAccess', state.email ?? t('accountUnknown'));
    } else {
      state.phase = 'error';
      state.error = t('errorGeneric', e instanceof Error ? e.message : String(e));
    }
  }
  render();
}

async function signIn() {
  const res = (await chrome.runtime.sendMessage({ type: 'signIn' } satisfies BackgroundMessage)) as {
    ok: boolean;
    error?: string;
  };
  if (res?.ok) {
    state.email ??= await getProfileEmail();
    await scan();
  } else {
    state.phase = 'error';
    state.error = t('errorGeneric', res?.error ?? 'sign-in failed');
    render();
  }
}

function openConfirm(checked: SourceEntry[], optional: SourceEntry[]) {
  state.confirm = [
    ...checked.map((source) => ({ source, checked: true })),
    ...optional.map((source) => ({ source, checked: false })),
  ];
  render();
}

async function startGrant() {
  const items = state.confirm?.filter((i) => i.checked) ?? [];
  state.confirm = null;
  state.reloaded = false;
  if (!state.page || items.length === 0) return render();
  await chrome.runtime.sendMessage({
    type: 'grant',
    destinationId: state.page.spreadsheetId,
    targets: items.map((i) => ({ spreadsheetId: i.source.spreadsheetId, accessError: i.source.accessError })),
  } satisfies BackgroundMessage);
  render();
}

function reloadTab() {
  if (state.tabId !== undefined) void chrome.tabs.reload(state.tabId);
  state.reloaded = true;
  render();
}

function openDiagnostics(e: Event) {
  e.preventDefault();
  void chrome.tabs.create({ url: chrome.runtime.getURL(`poc/poc.html?url=${encodeURIComponent(state.tabUrl)}`) });
}

// ---------- init ----------
async function init() {
  render();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  state.tabId = tab?.id;
  state.tabUrl = tab?.url ?? '';
  state.page = parseSpreadsheetPage(tab?.url);
  if (!state.page) {
    state.phase = 'notSheet';
    return render();
  }
  const key = grantKey(state.page.spreadsheetId);
  chrome.storage.session.onChanged.addListener((changes) => {
    if (!changes[key]) return;
    state.grant = changes[key].newValue as GrantState | undefined;
    render();
  });
  const [email, stored] = await Promise.all([getProfileEmail(), chrome.storage.session.get(key)]);
  state.email = email;
  state.grant = stored[key] as GrantState | undefined;
  await scan();
}

void init();
