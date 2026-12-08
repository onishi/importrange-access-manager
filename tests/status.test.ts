import { describe, expect, it } from 'vitest';
import { classifyCell, combineVerdicts } from '../src/lib/status';

const base = { suppressesErrors: false, sourceCount: 1 };

describe('classifyCell', () => {
  it('no error => granted', () => expect(classifyCell({ ...base, error: null }).status).toBe('granted'));
  it('no error but IFERROR => unknown', () =>
    expect(classifyCell({ ...base, suppressesErrors: true, error: null }).status).toBe('unknown'));
  it('connect prompt => needsAccess', () => {
    expect(classifyCell({ ...base, error: { type: 'REF', message: 'You need to connect these sheets.' } }).status).toBe('needsAccess');
    expect(classifyCell({ ...base, error: { type: 'REF', message: 'これらのシートを接続する必要があります。' } }).status).toBe('needsAccess');
  });
  it('unknown REF message => unknown, not guessed', () =>
    expect(classifyCell({ ...base, error: { type: 'REF', message: 'Something else' } }).status).toBe('unknown'));
  it('other errors => error', () =>
    expect(classifyCell({ ...base, error: { type: 'VALUE', message: 'Bad range' } })).toEqual({ status: 'error', detail: 'Bad range' }));
  it('loading => unknown', () => expect(classifyCell({ ...base, error: { type: 'LOADING' } }).status).toBe('unknown'));
  it('several sources in one cell => cannot attribute', () =>
    expect(classifyCell({ ...base, sourceCount: 2, error: { type: 'REF', message: 'You need to connect these sheets.' } }).status).toBe('unknown'));
});

describe('combineVerdicts', () => {
  it('priority', () => {
    expect(combineVerdicts([{ status: 'granted' }, { status: 'needsAccess' }]).status).toBe('needsAccess');
    expect(combineVerdicts([{ status: 'error' }, { status: 'granted' }]).status).toBe('granted');
    expect(combineVerdicts([{ status: 'unknown' }, { status: 'error' }]).status).toBe('error');
    expect(combineVerdicts([]).status).toBe('unknown');
  });
});
