import { describe, expect, it } from 'vitest';
import { classifySourceArg, mayContainImportRange, parseFormula } from '../src/lib/formula-parser';

const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcd';
const URL = `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`;

describe('parseFormula', () => {
  it('finds a URL source', () => {
    const p = parseFormula(`=IMPORTRANGE("${URL}","Sheet1!A1:C10")`);
    expect(p.calls).toEqual([{ source: { kind: 'literal', spreadsheetId: ID }, rangeArgText: '"Sheet1!A1:C10"' }]);
    expect(p.suppressesErrors).toBe(false);
  });

  it('finds a bare ID source, case-insensitive, with spaces', () => {
    const p = parseFormula(`=importrange ( "${ID}" , "A:B")`);
    expect(p.calls[0].source).toEqual({ kind: 'literal', spreadsheetId: ID });
  });

  it('finds nested calls and flags error suppression', () => {
    const p = parseFormula(`=IFERROR(QUERY(IMPORTRANGE("${ID}","A:C"),"select Col1 where Col2 > 0",1),"")`);
    expect(p.calls).toHaveLength(1);
    expect(p.suppressesErrors).toBe(true);
  });

  it('finds several calls in array literals', () => {
    const p = parseFormula(`={IMPORTRANGE("${ID}","A1:B");IMPORTRANGE("${URL}","C1:D")}`);
    expect(p.calls.map((c) => c.source)).toEqual([
      { kind: 'literal', spreadsheetId: ID },
      { kind: 'literal', spreadsheetId: ID },
    ]);
  });

  it('ignores IMPORTRANGE inside string literals and other function names', () => {
    expect(parseFormula('="IMPORTRANGE(""x"")"').calls).toHaveLength(0);
    expect(parseFormula('=MYIMPORTRANGE("x","y")').calls).toHaveLength(0);
  });

  it('handles commas and parentheses inside the range string', () => {
    const p = parseFormula(`=IMPORTRANGE("${ID}","'Sales, 2024 (Q1)'!A1:B")`);
    expect(p.calls[0].rangeArgText).toBe(`"'Sales, 2024 (Q1)'!A1:B"`);
  });

  it('accepts ; as argument separator', () => {
    expect(parseFormula(`=IMPORTRANGE("${ID}";"A1:B")`).calls[0].source.kind).toBe('literal');
  });

  it('folds literal concatenation', () => {
    const p = parseFormula(`=IMPORTRANGE("https://docs.google.com/spreadsheets/d/" & "${ID}","A1")`);
    expect(p.calls[0].source).toEqual({ kind: 'literal', spreadsheetId: ID });
  });
});

describe('classifySourceArg', () => {
  it('cell references', () => {
    expect(classifySourceArg('A1')).toEqual({ kind: 'cell', sheetName: null, a1: 'A1', text: 'A1' });
    expect(classifySourceArg('Config!$B$2')).toMatchObject({ kind: 'cell', sheetName: 'Config', a1: 'B2' });
    expect(classifySourceArg("'It''s config'!c3")).toMatchObject({ kind: 'cell', sheetName: "It's config", a1: 'C3' });
  });
  it('named ranges', () => {
    expect(classifySourceArg('SOURCE_URL')).toMatchObject({ kind: 'named', name: 'SOURCE_URL' });
  });
  it('dynamic expressions', () => {
    expect(classifySourceArg('INDEX(Config!A:A, 2)').kind).toBe('dynamic');
    expect(classifySourceArg('"https://docs.google.com/spreadsheets/d/" & A1').kind).toBe('dynamic');
    expect(classifySourceArg('Config!A1:A2').kind).toBe('dynamic');
  });
  it('invalid literals', () => {
    expect(classifySourceArg('"not an id"')).toMatchObject({ kind: 'invalid' });
    expect(classifySourceArg('""')).toMatchObject({ kind: 'invalid' });
  });
});

describe('mayContainImportRange', () => {
  it('filters', () => {
    expect(mayContainImportRange('=importrange(A1,"x")')).toBe(true);
    expect(mayContainImportRange('IMPORTRANGE text')).toBe(false);
    expect(mayContainImportRange(42)).toBe(false);
  });
});
