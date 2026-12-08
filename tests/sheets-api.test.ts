import { expect, it } from 'vitest';
import { chunkParams, columnToLetters, quoteSheetName, toA1 } from '../src/lib/sheets-api';

it('A1 notation', () => {
  expect(columnToLetters(0)).toBe('A');
  expect(columnToLetters(25)).toBe('Z');
  expect(columnToLetters(26)).toBe('AA');
  expect(columnToLetters(701)).toBe('ZZ');
  expect(columnToLetters(702)).toBe('AAA');
  expect(toA1(9, 2)).toBe('C10');
  expect(quoteSheetName("It's")).toBe("'It''s'");
});

it('chunks long query strings', () => {
  const items = Array.from({ length: 2000 }, (_, i) => `'Sheet'!A${i + 1}`);
  const chunks = chunkParams('https://x/', 'ranges', items);
  expect(chunks.length).toBeGreaterThan(1);
  expect(chunks.flat()).toEqual(items);
});
