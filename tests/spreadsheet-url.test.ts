import { describe, expect, it } from 'vitest';
import { cellUrl, extractSpreadsheetId, parseSpreadsheetPage } from '../src/lib/spreadsheet-url';

const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcd';

describe('parseSpreadsheetPage', () => {
  it('parses edit URLs', () => {
    expect(parseSpreadsheetPage(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=123`)).toEqual({
      spreadsheetId: ID, authUserIndex: null, gid: '123',
    });
  });
  it('parses multi-account URLs', () => {
    expect(parseSpreadsheetPage(`https://docs.google.com/spreadsheets/u/1/d/${ID}/edit`)?.authUserIndex).toBe(1);
    expect(parseSpreadsheetPage(`https://docs.google.com/spreadsheets/d/${ID}/edit?authuser=2`)?.authUserIndex).toBe(2);
  });
  it('rejects other pages', () => {
    expect(parseSpreadsheetPage('https://docs.google.com/document/d/abc/edit')).toBeNull();
    expect(parseSpreadsheetPage(`https://evil.example/spreadsheets/d/${ID}`)).toBeNull();
    expect(parseSpreadsheetPage('chrome://extensions')).toBeNull();
    expect(parseSpreadsheetPage(undefined)).toBeNull();
  });
});

describe('extractSpreadsheetId', () => {
  it('accepts URLs and IDs', () => {
    expect(extractSpreadsheetId(` https://docs.google.com/spreadsheets/d/${ID}/edit `)).toBe(ID);
    expect(extractSpreadsheetId(ID)).toBe(ID);
    expect(extractSpreadsheetId('https://docs.google.com/spreadsheet/ccc?key=abcdefghijklmnopqrstuvwxyz')).toBe('abcdefghijklmnopqrstuvwxyz');
  });
  it('rejects non-IDs', () => {
    expect(extractSpreadsheetId('hello')).toBeNull();
    expect(extractSpreadsheetId('https://example.com/x')).toBeNull();
  });
});

it('cellUrl', () => {
  expect(cellUrl(ID, 5, 'B2', 1)).toBe(`https://docs.google.com/spreadsheets/u/1/d/${ID}/edit#gid=5&range=B2`);
});
