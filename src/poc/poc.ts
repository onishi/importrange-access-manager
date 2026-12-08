import { getProfileEmail, SCOPE_READ, SCOPE_WRITE, tokenProvider } from '../lib/auth';
import { grantAll } from '../lib/grant';
import { scanSpreadsheet, type ScanResult } from '../lib/scan';
import { parseSpreadsheetPage } from '../lib/spreadsheet-url';

const $ = (id: string) => document.getElementById(id)!;
const log = (msg: string) => {
  $('log').textContent += `[${new Date().toLocaleTimeString()}] ${msg}\n`;
};

const tabUrl = new URLSearchParams(location.search).get('url');
const page = parseSpreadsheetPage(tabUrl);
$('tab').textContent = page ? `${page.spreadsheetId} (authuser index: ${page.authUserIndex ?? 'none'})` : `Not a spreadsheet: ${tabUrl}`;
void getProfileEmail().then((e) => ($('email').textContent = e ?? '(unknown – identity.email not available)'));

const readToken = tokenProvider([SCOPE_READ], true);
let last: ScanResult | null = null;

function render(r: ScanResult) {
  const tbody = $('sources').querySelector('tbody')!;
  tbody.replaceChildren();
  for (const s of r.sources) {
    const tr = document.createElement('tr');
    const cells = s.cells.map((c) => `${c.sheetTitle}!${c.a1}`).join(', ');
    for (const text of [s.spreadsheetId, s.title ?? `ERROR: ${s.accessError}`, `${s.cells.length}: ${cells}`, `${s.status} ${s.statusDetail ?? ''}`]) {
      const td = document.createElement('td');
      td.textContent = text;
      tr.append(td);
    }
    const td = document.createElement('td');
    const b = document.createElement('button');
    b.textContent = 'Grant';
    b.onclick = () => void grantOne(s.spreadsheetId, s.accessError);
    td.append(b);
    tr.append(td);
    tbody.append(tr);
  }
  $('raw').textContent = JSON.stringify({ unresolved: r.unresolved, cells: r.debugCells }, null, 2);
}

$('scan').onclick = async () => {
  if (!page) return log('Not a Google Sheets tab.');
  try {
    log('Scanning…');
    const t0 = performance.now();
    last = await scanSpreadsheet(readToken, page.spreadsheetId);
    log(`Done in ${Math.round(performance.now() - t0)} ms: "${last.title}", ${last.importRangeCellCount} IMPORTRANGE cells, ${last.sources.length} sources, ${last.unresolved.length} unresolved.`);
    render(last);
  } catch (e) {
    log(`Scan failed: ${e instanceof Error ? `${e.name} ${e.message}` : e}`);
  }
};

async function grantOne(sourceId: string, accessError: string | null) {
  if (!page) return;
  const ok = confirm(
    `Allow ${page.spreadsheetId} to import from ${sourceId}?\n\n` +
      'Note: this is not limited to the referenced range. Editors of the destination spreadsheet ' +
      'will be able to import ANY range of the source spreadsheet.',
  );
  if (!ok) return;
  try {
    const writeToken = tokenProvider([SCOPE_WRITE], true);
    const [o] = await grantAll(writeToken, page.spreadsheetId, [{ spreadsheetId: sourceId, accessError }], () => {});
    log(`Grant ${sourceId}: ${JSON.stringify(o, null, 2)}`);
    log('Reload the spreadsheet tab, then Scan again to see whether the status changed.');
  } catch (e) {
    log(`Grant failed: ${e instanceof Error ? e.message : e}`);
  }
}
