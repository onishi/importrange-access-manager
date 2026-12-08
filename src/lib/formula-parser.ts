/**
 * Finds IMPORTRANGE calls in a formula and classifies the first argument (the source spreadsheet).
 * Pure functions, no I/O: values of referenced cells are resolved elsewhere (see scan.ts).
 */
import { extractSpreadsheetId } from './spreadsheet-url';

export type SourceArg =
  /** The source ID could be read from the formula text itself. */
  | { kind: 'literal'; spreadsheetId: string }
  /** The source is a literal that is not a valid spreadsheet URL/ID. */
  | { kind: 'invalid'; text: string }
  /** A single cell reference, e.g. A1, Sheet1!$B$2, 'My sheet'!C3. Can be resolved by reading that cell. */
  | { kind: 'cell'; sheetName: string | null; a1: string; text: string }
  /** A bare identifier that may be a named range. Can be resolved by reading it. */
  | { kind: 'named'; name: string; text: string }
  /** Any other expression (function call, concatenation with refs, ...). Not resolvable statically. */
  | { kind: 'dynamic'; text: string };

export interface ImportRangeCall {
  source: SourceArg;
  /** Raw text of the second argument (range string), if present. */
  rangeArgText: string | null;
}

export interface ParsedFormula {
  calls: ImportRangeCall[];
  /**
   * True when the formula hides errors (IFERROR etc.). A non-error result of such a cell
   * does NOT prove that access is granted.
   */
  suppressesErrors: boolean;
}

const FN_NAME = /IMPORTRANGE\s*\(/iy;
const ERROR_SUPPRESSORS = /\b(IFERROR|IFNA|ISERROR|ISERR|ISNA|ERROR\.TYPE|IFS|IF)\s*\(/i;

/** Returns the end index (exclusive) of a string literal starting at `start` (which must be a `"`). */
function skipString(f: string, start: number): number {
  let i = start + 1;
  while (i < f.length) {
    if (f[i] === '"') {
      if (f[i + 1] === '"') {
        i += 2;
        continue;
      }
      return i + 1;
    }
    i++;
  }
  return f.length;
}

/** Same for sheet-name quotes: 'It''s a sheet'!A1 */
function skipSingleQuoted(f: string, start: number): number {
  let i = start + 1;
  while (i < f.length) {
    if (f[i] === "'") {
      if (f[i + 1] === "'") {
        i += 2;
        continue;
      }
      return i + 1;
    }
    i++;
  }
  return f.length;
}

function isIdentChar(c: string | undefined): boolean {
  return c !== undefined && /[A-Za-z0-9_.]/.test(c);
}

/**
 * Splits the arguments of a call whose opening parenthesis is at `open`.
 * Returns the raw argument texts and the index just after the closing parenthesis.
 */
function splitArgs(f: string, open: number): { args: string[]; end: number } {
  const args: string[] = [];
  let depth = 0; // nesting of () and {} inside the call
  let argStart = open + 1;
  let i = open + 1;
  while (i < f.length) {
    const c = f[i];
    if (c === '"') {
      i = skipString(f, i);
      continue;
    }
    if (c === "'") {
      i = skipSingleQuoted(f, i);
      continue;
    }
    if (c === '(' || c === '{') depth++;
    else if (c === ')' || c === '}') {
      if (depth === 0 && c === ')') {
        args.push(f.slice(argStart, i));
        return { args, end: i + 1 };
      }
      depth--;
    } else if ((c === ',' || c === ';') && depth === 0) {
      // ';' is the argument separator in some locales; inside {} it is a row separator, handled by depth.
      args.push(f.slice(argStart, i));
      argStart = i + 1;
    }
    i++;
  }
  // Unbalanced formula: return what we have.
  args.push(f.slice(argStart));
  return { args, end: f.length };
}

/** Decodes a formula string literal: "a""b" -> a"b. Returns null if `text` is not exactly one literal. */
function decodeStringLiteral(text: string): string | null {
  const t = text.trim();
  if (t.length < 2 || t[0] !== '"') return null;
  if (skipString(t, 0) !== t.length || t[t.length - 1] !== '"') return null;
  return t.slice(1, -1).replace(/""/g, '"');
}

/** Folds "a" & "b" & "c" into a single string if every operand is a literal. */
function foldConcatenation(text: string): string | null {
  const parts: string[] = [];
  let i = 0;
  const t = text.trim();
  let start = 0;
  while (i < t.length) {
    if (t[i] === '"') {
      i = skipString(t, i);
      continue;
    }
    if (t[i] === '&') {
      parts.push(t.slice(start, i));
      start = i + 1;
    }
    i++;
  }
  parts.push(t.slice(start));
  let out = '';
  for (const p of parts) {
    const s = decodeStringLiteral(p);
    if (s === null) return null;
    out += s;
  }
  return out;
}

const CELL_REF =
  /^(?:(?<sheet>'(?:[^']|'')+'|[A-Za-z0-9_.]+)!)?(?<a1>\$?[A-Za-z]{1,3}\$?\d+)$/;
const NAMED = /^[A-Za-z_][A-Za-z0-9_.]*$/;

export function classifySourceArg(raw: string): SourceArg {
  const text = raw.trim();
  const literal = foldConcatenation(text);
  if (literal !== null) {
    const id = extractSpreadsheetId(literal);
    return id ? { kind: 'literal', spreadsheetId: id } : { kind: 'invalid', text };
  }
  const cell = CELL_REF.exec(text);
  if (cell?.groups) {
    let sheet = cell.groups.sheet ?? null;
    if (sheet && sheet.startsWith("'")) sheet = sheet.slice(1, -1).replace(/''/g, "'");
    return { kind: 'cell', sheetName: sheet, a1: cell.groups.a1.replace(/\$/g, '').toUpperCase(), text };
  }
  if (NAMED.test(text) && !/^(TRUE|FALSE)$/i.test(text)) return { kind: 'named', name: text, text };
  return { kind: 'dynamic', text };
}

/** Finds every IMPORTRANGE call in a formula, including nested ones. */
export function parseFormula(formula: string): ParsedFormula {
  const calls: ImportRangeCall[] = [];
  let suppressesErrors = false;
  let i = 0;
  // Scan the formula outside of string literals.
  let code = '';
  while (i < formula.length) {
    const c = formula[i];
    if (c === '"') {
      const end = skipString(formula, i);
      code += ' '.repeat(end - i);
      i = end;
      continue;
    }
    if (c === "'") {
      const end = skipSingleQuoted(formula, i);
      code += ' '.repeat(end - i);
      i = end;
      continue;
    }
    code += c;
    i++;
  }
  // `code` has the same length as `formula`, with literals blanked, so indices match.
  for (let p = 0; p < code.length; p++) {
    if (isIdentChar(code[p - 1])) continue;
    FN_NAME.lastIndex = p;
    const m = FN_NAME.exec(code);
    if (!m) continue;
    const open = p + m[0].length - 1;
    const { args } = splitArgs(formula, open);
    calls.push({
      source: classifySourceArg(args[0] ?? ''),
      rangeArgText: args.length > 1 ? args[1].trim() : null,
    });
  }
  if (ERROR_SUPPRESSORS.test(code)) suppressesErrors = true;
  return { calls, suppressesErrors };
}

/** Cheap pre-filter before full parsing. */
export function mayContainImportRange(formula: unknown): formula is string {
  return typeof formula === 'string' && formula.startsWith('=') && /IMPORTRANGE/i.test(formula);
}
