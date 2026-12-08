import { afterEach, describe, expect, it, vi } from 'vitest';
import { scanSpreadsheet } from '../src/lib/scan';
import { grantAll } from '../src/lib/grant';

const DEST = 'D'.repeat(44);
const A = 'A'.repeat(44);
const B = 'B'.repeat(44);
const C = 'C'.repeat(44);
const token = async () => 'tok';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

describe('scanSpreadsheet', () => {
  it('finds, resolves, dedupes and classifies sources', async () => {
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = decodeURIComponent(String(input));
      if (url.includes('fields=spreadsheetId'))
        return json({ spreadsheetId: DEST, properties: { title: 'Monthly' }, sheets: [
          { properties: { sheetId: 0, title: 'Main', sheetType: 'GRID' } },
          { properties: { sheetId: 7, title: 'Chart', sheetType: 'OBJECT' } },
        ] });
      if (url.includes('valueRenderOption=FORMULA'))
        return json({ valueRanges: [{ range: "'Main'!A1:C2", values: [
          [`=IMPORTRANGE("${A}","x!A1")`, `=QUERY(IMPORTRANGE("https://docs.google.com/spreadsheets/d/${A}/edit","y!A:B"),"select *")`, 'text'],
          [`=IMPORTRANGE(C1,"z!A1")`, `=IMPORTRANGE("a"&B1,"z")`, B],
        ] }] });
      if (url.includes('valueRenderOption=UNFORMATTED_VALUE'))
        return json({ valueRanges: [{ range: "'Main'!C1", values: [[`https://docs.google.com/spreadsheets/d/${B}/edit`]] }] });
      if (url.includes('includeGridData=true'))
        return json({ sheets: [{ properties: { sheetId: 0 }, data: [
          { rowData: [{ values: [{ effectiveValue: { errorValue: { type: 'REF', message: 'You need to connect these sheets.' } } }] }] },
          { startColumn: 1, rowData: [{ values: [{}] }] },
          { startRow: 1, rowData: [{ values: [{}] }] },
          { startRow: 1, startColumn: 1, rowData: [{ values: [{ effectiveValue: { errorValue: { type: 'REF', message: 'x' } } }] }] },
        ] }] });
      if (url.includes(`/${A}?fields=properties.title`)) return json({ properties: { title: 'Sales' } });
      if (url.includes(`/${B}?fields=properties.title`)) return json({ error: { message: 'The caller does not have permission' } }, 403);
      throw new Error(`unexpected ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const r = await scanSpreadsheet(token, DEST);
    expect(r.title).toBe('Monthly');
    expect(r.importRangeCellCount).toBe(4);
    expect(r.sources).toHaveLength(2);
    const a = r.sources.find((s) => s.spreadsheetId === A)!;
    expect(a).toMatchObject({ title: 'Sales', status: 'needsAccess', accessError: null });
    expect(a.cells.map((c) => c.a1)).toEqual(['A1', 'B1']);
    const b = r.sources.find((s) => s.spreadsheetId === B)!;
    expect(b).toMatchObject({ title: null, status: 'granted' });
    expect(b.accessError).toContain('403');
    expect(r.unresolved).toEqual([expect.objectContaining({ reason: 'dynamic', text: '"a"&B1' })]);
    // The chart sheet is not read.
    expect(fetchMock.mock.calls.some((c) => decodeURIComponent(String(c[0])).includes("'Chart'"))).toBe(false);
  });
});

describe('grantAll', () => {
  it('continues after failures and skips inaccessible sources', async () => {
    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      expect(init?.method).toBe('POST');
      expect(init?.credentials).toBe('omit');
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
      const url = String(input);
      if (url.includes(`donorDocId=${A}`)) return new Response(')]}\'\n{}', { status: 200 });
      return new Response('nope', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const progress: number[] = [];
    const out = await grantAll(token, DEST, [
      { spreadsheetId: B, accessError: null },
      { spreadsheetId: C, accessError: '403' },
      { spreadsheetId: A, accessError: null },
    ], (done) => progress.push(done));
    expect(out.map((o) => o.result)).toEqual(['failed', 'skipped', 'success']);
    expect(progress).toEqual([1, 2, 3]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `https://docs.google.com/spreadsheets/d/${DEST}/externaldata/addimportrangepermissions?donorDocId=${B}`,
    );
  });
});
